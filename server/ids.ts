import { Router } from 'express'
import { currentUserId, requireAuth } from './auth.ts'
import { ids } from './idGenerator.ts'

export const idsRouter = Router()
idsRouter.use(requireAuth)
const reservations = new Map<string, { count: number; until: number }>()

/** Small batches keep creation synchronous in the UI and bound upstream concurrency. */
idsRouter.post('/reserve', async (req, res) => {
  const count: unknown = req.body?.count
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 64)
    return void res.status(400).json({ error: 'Choose between 1 and 64 IDs.' })
  const now = Date.now()
  for (const [key, value] of reservations) if (value.until <= now) reservations.delete(key)
  const userId = currentUserId(res)
  const usage = reservations.get(userId) ?? { count: 0, until: now + 60_000 }
  if (usage.count + count > 256)
    return void res.status(429).json({ error: 'Too many ID reservations. Try again in a minute.' })
  usage.count += count
  reservations.set(userId, usage)
  res.set('Cache-Control', 'no-store').json({ ids: await ids.reserve(count) })
})
