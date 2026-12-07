import { foxopsRouter } from './foxops.ts'
import express, { type NextFunction, type Request, type Response } from 'express'
import { isCollection, type HealthResponse, type StoredRecord } from '../shared/storage.ts'
import { gitRouter } from './git.ts'
import { widgetsRouter } from './widgets/index.ts'
import { animeRouter } from './anime/index.ts'
import { startAnimeWorker } from './anime/worker.ts'
import { careRouter, startCareWorker } from './care/worker.ts'
import { drainWorkers } from './workers.ts'
import {
  authRouter,
  currentUserId,
  loadSignupSetting,
  requireAuth,
  sameOriginOnly,
  startSessionCleanup,
} from './auth.ts'
import { adminRouter, ensureSuperuser } from './admin.ts'
import * as db from './db.ts'
import { loadAppPolicy } from './appAccess.ts'
import { idsRouter } from './ids.ts'
import { activityRouter } from './managementInsights.ts'
import { serveClient } from './static.ts'

const serveWeb =
  !process.argv.includes('--api-only') &&
  (process.env.SERVE_CLIENT === 'true' || process.argv.includes('--serve-client'))
const app = express()
app.disable('x-powered-by')
// Behind a reverse proxy, set TRUST_PROXY so req.ip and req.secure reflect the real client.
if (process.env.TRUST_PROXY) {
  const proxy = process.env.TRUST_PROXY
  app.set('trust proxy', /^\d+$/.test(proxy) ? Number(proxy) : proxy)
}
app.use(express.json({ limit: '64mb' }))
app.use('/api', sameOriginOnly)

function collectionParam(req: Request, res: Response) {
  const name = String(req.params.collection)
  if (!isCollection(name)) {
    res.status(404).json({ error: `Unknown collection "${name}"` })
    return null
  }
  return name
}

function isRecordArray(value: unknown): value is StoredRecord[] {
  return Array.isArray(value) && value.every((r) => r && typeof r === 'object' && typeof r.id === 'string')
}

app.get('/api/health', async (_req, res) => {
  try {
    const body: HealthResponse = { ok: true, backend: 'mariadb', serverVersion: await db.serverVersion() }
    res.json(body)
  } catch (error) {
    console.error(error)
    const body: HealthResponse = { ok: false, backend: 'mariadb', error: 'Database unavailable' }
    res.status(503).json(body)
  }
})

app.use('/api/auth', authRouter)
app.use('/api/admin', adminRouter)
app.use('/api/activity', activityRouter)
app.use('/api/ids', idsRouter)
app.use('/api/git', gitRouter)
app.use('/api/foxops', foxopsRouter)
app.use('/api/care', careRouter)
app.use('/api/widgets', widgetsRouter)
app.use('/api/anime', animeRouter)

// Everything below operates on the signed-in user's data only.
const data = express.Router()
data.use(requireAuth)

data.get('/usage', async (_req, res) => {
  res.json({ usedBytes: await db.usage(currentUserId(res)), quotaBytes: null })
})

// Account archives are available to the signed-in owner.
data.get('/export/:collection', async (req, res) => {
  const collection = collectionParam(req, res)
  if (collection) res.set('Cache-Control', 'no-store').json(await db.getAll(currentUserId(res), collection))
})

data.get('/:collection', async (req, res) => {
  const collection = collectionParam(req, res)
  if (!collection) return
  res.json(await db.getAll(currentUserId(res), collection))
})

data.get('/:collection/:id', async (req, res) => {
  const collection = collectionParam(req, res)
  if (!collection) return
  const id = String(req.params.id)
  const record = await db.getOne(currentUserId(res), collection, id)
  if (record) res.json(record)
  else res.status(404).json({ error: 'Not found' })
})

/** Upsert a batch of records. */
data.post('/:collection/put', async (req, res) => {
  const collection = collectionParam(req, res)
  if (!collection) return
  if (!isRecordArray(req.body)) {
    res.status(400).json({ error: 'Expected an array of records with string ids' })
    return
  }
  await db.putMany(currentUserId(res), collection, req.body)
  res.status(204).end()
})

/** Delete a batch of records by id. */
data.post('/:collection/delete', async (req, res) => {
  const collection = collectionParam(req, res)
  if (!collection) return
  const ids: unknown = req.body
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
    res.status(400).json({ error: 'Expected an array of ids' })
    return
  }
  await db.deleteMany(currentUserId(res), collection, ids)
  res.status(204).end()
})

data.delete('/:collection', async (req, res) => {
  const collection = collectionParam(req, res)
  if (!collection) return
  await db.clear(currentUserId(res), collection)
  res.status(204).end()
})

app.use('/api', data)

// Unknown API routes get JSON (not Express's HTML page) so the client can say what went wrong.
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `The FoxOS API has no route ${req.method} ${req.originalUrl}. It may be running an older version than the web app; restart it.`,
  })
})

if (serveWeb) serveClient(app)

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error)
  res.status(500).json({ error: 'Internal server error' })
})

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '127.0.0.1'

await db.migrate()
await loadSignupSetting()
await loadAppPolicy()
await ensureSuperuser()
startSessionCleanup()
startCareWorker()
startAnimeWorker()
const server = app.listen(port, host, () => {
  console.log(`FoxOS server listening on http://${host}:${port}`)
  // Under PM2 (wait_ready), the process only counts as online once it is accepting requests.
  process.send?.('ready')
})

let stopping = false
function shutdown(signal: string) {
  if (stopping) return
  stopping = true
  console.log(`${signal} received, shutting down`)
  // Stop accepting requests and starting worker ticks, let in-flight ones finish, then release
  // the database pools. A tick cut off mid-way could re-send its notifications after the restart.
  const workers = drainWorkers()
  server.close(
    () =>
      void workers.then(async () => {
        await db.pool.end().catch(console.error)
        process.exit(0)
      }),
  )
  server.closeIdleConnections()
  // Give up after PM2's kill_timeout would have anyway.
  setTimeout(() => process.exit(1), 8000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('message', (message) => {
  if (message === 'shutdown') shutdown('PM2 shutdown')
})
