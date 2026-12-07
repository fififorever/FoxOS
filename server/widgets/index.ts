import { requireApp } from '../appAccess.ts'
import { Router, type Response } from 'express'
import {
  INTEGRATION_DEFS,
  isIntegrationKind,
  type FeedResult,
  type IntegrationInput,
  type IntegrationsStatus,
  type IntegrationSummary,
  type IntegrationTestResult,
  type PingResult,
} from '../../shared/widgets.ts'
import { currentUserId, requireAuth } from '../auth.ts'
import * as db from '../db.ts'
import { findFavicon, type Icon } from './favicon.ts'
import { ADAPTERS } from './integrations/index.ts'
import type { Adapter, AdapterContext } from './integrations/types.ts'
import { createCache, isPrivileged, OutboundError, outboundFetch, readTextCapped } from './outbound.ts'
import { open, seal, secretsConfigured, secretsError, SecretDecryptionError } from '../secrets.ts'

const FEED_MAX_BYTES = 2 * 1024 * 1024
const MAX_PING_URLS = 20

// Cache keys always start with the user id: the owner may fetch private hosts, so their results must never reach another account.
const feedCache = createCache(10 * 60_000)
const pingCache = createCache(60_000)
const integrationCache = createCache(10_000)
const faviconCache = createCache(24 * 60 * 60_000)

export const widgetsRouter = Router()
widgetsRouter.use(requireAuth, requireApp('widgets'))

/** Turns expected failures (bad URL, unreachable host, rejected token) into a 502 with a readable message. */
async function respond<T>(res: Response, load: () => Promise<T>) {
  try {
    res.json(await load())
  } catch (error) {
    if (error instanceof OutboundError) return void res.status(502).json({ error: error.message })
    throw error
  }
}

widgetsRouter.get('/status', async (_req, res) => {
  const body: IntegrationsStatus = {
    available: secretsConfigured(),
    owner: await isPrivileged(currentUserId(res)),
    error: secretsError(),
  }
  res.json(body)
})

// ---- feeds & status checks ------------------------------------------------------

widgetsRouter.get('/feed', async (req, res) => {
  const url = String(req.query.url ?? '')
  const userId = currentUserId(res)
  await respond(res, () =>
    feedCache.get<FeedResult>(`${userId}|${url}`, async () => {
      const response = await outboundFetch(url, {
        userId,
        headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' },
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new OutboundError(`The feed answered ${response.status}.`)
      }
      return { xml: await readTextCapped(response, FEED_MAX_BYTES), fetchedAt: Date.now() }
    }),
  )
})

/**
 * A site's icon, for bookmark tiles. Served from our own origin, so the headers keep a hostile SVG
 * inert even if someone opens this URL directly instead of through an <img>.
 */
widgetsRouter.get('/favicon', async (req, res) => {
  const url = String(req.query.url ?? '')
  const userId = currentUserId(res)
  let icon: Icon | null = null
  try {
    icon = await faviconCache.get(`${userId}|${url}`, () => findFavicon(userId, url))
  } catch {
    // Blocked or invalid URL: same answer as "no icon".
  }
  if (!icon) return void res.status(404).json({ error: 'No icon found.' })
  res.set({
    'Content-Type': icon.type,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  })
  res.send(icon.body)
})

async function ping(userId: string, url: string): Promise<PingResult> {
  const started = performance.now()
  try {
    let response = await outboundFetch(url, { userId, method: 'HEAD', timeoutMs: 5_000 })
    // Some servers refuse HEAD; ask again with GET and drop the body.
    if (response.status === 405 || response.status === 501)
      response = await outboundFetch(url, { userId, timeoutMs: 5_000 })
    await response.body?.cancel()
    // A login page or an auth challenge still means the service is up.
    return { url, ok: response.status < 500, status: response.status, ms: Math.round(performance.now() - started) }
  } catch (error) {
    return { url, ok: false, status: null, ms: null, error: error instanceof Error ? error.message : 'Unreachable.' }
  }
}

widgetsRouter.post('/ping', async (req, res) => {
  const urls = (req.body as { urls?: unknown })?.urls
  if (
    !Array.isArray(urls) ||
    urls.length > MAX_PING_URLS ||
    !urls.every((u) => typeof u === 'string' && u.length <= 500)
  ) {
    return void res.status(400).json({ error: `Send up to ${MAX_PING_URLS} URLs.` })
  }
  const userId = currentUserId(res)
  res.json(
    await Promise.all((urls as string[]).map((url) => pingCache.get(`${userId}|${url}`, () => ping(userId, url)))),
  )
})

// ---- integrations ---------------------------------------------------------------

const integrations = Router()
widgetsRouter.use('/integrations', integrations)

integrations.use((_req, res, next) => {
  if (secretsConfigured()) return next()
  res.status(503).json({ error: secretsError() })
})

function summarize(row: db.IntegrationRow): IntegrationSummary | null {
  if (!isIntegrationKind(row.kind)) return null
  let secretKeys: string[] = []
  try {
    secretKeys = Object.keys(open(row.secrets)).filter((k) => k)
  } catch {
    // Sealed under a different key; the user has to enter the secrets again.
  }
  return { id: row.id, kind: row.kind, name: row.name, url: row.url, insecureTls: row.insecure_tls === 1, secretKeys }
}

function readInput(body: unknown): IntegrationInput | string {
  const input = body as Partial<IntegrationInput> | null
  if (!input || !isIntegrationKind(input.kind)) return 'Unknown integration type.'
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name || name.length > 100) return 'Give the integration a name (up to 100 characters).'
  const url = typeof input.url === 'string' ? input.url.trim() : ''
  try {
    const parsed = new URL(url)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || url.length > 500) throw new Error()
  } catch {
    return 'Enter the service URL, starting with http:// or https://.'
  }
  const allowed = new Set(INTEGRATION_DEFS[input.kind].secrets.map((s) => s.key))
  const secrets: Record<string, string> = {}
  for (const [key, value] of Object.entries(input.secrets ?? {})) {
    if (allowed.has(key) && typeof value === 'string' && value.trim()) secrets[key] = value.trim().slice(0, 1000)
  }
  return { kind: input.kind, name, url, insecureTls: input.insecureTls === true, secrets }
}

async function contextFor(
  res: Response,
  id: string,
): Promise<{ ctx: AdapterContext; row: db.IntegrationRow; adapter: Adapter } | null> {
  const userId = currentUserId(res)
  const row = await db.getIntegration(userId, id)
  if (!row || !isIntegrationKind(row.kind)) {
    res.status(404).json({ error: 'That integration no longer exists.' })
    return null
  }
  let secrets: Record<string, string>
  try {
    secrets = open(row.secrets)
  } catch {
    res.status(409).json({ error: new SecretDecryptionError().message })
    return null
  }
  return {
    row,
    adapter: ADAPTERS[row.kind],
    ctx: { userId, url: row.url.replace(/\/+$/, ''), insecureTls: row.insecure_tls === 1, secrets },
  }
}

integrations.get('/', async (_req, res) => {
  const rows = await db.listIntegrations(currentUserId(res))
  res.json(rows.map(summarize).filter(Boolean))
})

integrations.put('/:id', async (req, res) => {
  const id = String(req.params.id)
  if (!/^[\w-]{1,64}$/.test(id)) return void res.status(400).json({ error: 'Invalid id.' })
  const input = readInput(req.body)
  if (typeof input === 'string') return void res.status(400).json({ error: input })
  const userId = currentUserId(res)
  const existing = await db.getIntegration(userId, id)
  let kept: Record<string, string> = {}
  if (existing && existing.kind === input.kind) {
    try {
      kept = open(existing.secrets)
    } catch {
      // A settings edit must not erase encrypted credentials while key configuration is unresolved.
      return void res.status(409).json({ error: new SecretDecryptionError().message })
    }
  }
  await db.putIntegration(userId, {
    id,
    kind: input.kind,
    name: input.name,
    url: input.url,
    insecure_tls: input.insecureTls ? 1 : 0,
    secrets: seal({ ...kept, ...input.secrets }),
  })
  integrationCache.deletePrefix(`${userId}|${id}|`)
  res.json(summarize((await db.getIntegration(userId, id))!))
})

integrations.delete('/:id', async (req, res) => {
  const userId = currentUserId(res)
  await db.deleteIntegration(userId, String(req.params.id))
  integrationCache.deletePrefix(`${userId}|${String(req.params.id)}|`)
  res.status(204).end()
})

integrations.post('/:id/test', async (req, res) => {
  const found = await contextFor(res, String(req.params.id))
  if (!found) return
  let result: IntegrationTestResult
  try {
    result = { ok: true, message: await found.adapter.test(found.ctx) }
  } catch (error) {
    if (!(error instanceof OutboundError)) throw error
    result = { ok: false, message: error.message }
  }
  res.json(result)
})

for (const capability of ['health', 'guests'] as const) {
  integrations.get(`/:id/${capability}`, async (req, res) => {
    const found = await contextFor(res, String(req.params.id))
    if (!found) return
    const load = found.adapter[capability]
    if (!load)
      return void res
        .status(400)
        .json({ error: `${INTEGRATION_DEFS[found.adapter.kind].name} does not provide ${capability}.` })
    await respond(res, () =>
      integrationCache.get<unknown>(`${found.ctx.userId}|${found.row.id}|${capability}`, () => load(found.ctx)),
    )
  })
}
