import { Router } from 'express'
import { runCareTick, type CareRepo } from '../../shared/care/engine.ts'
import type { CareServerStatus, CareTestResult } from '../../shared/care/api.ts'
import { formatTestMessage } from '../../shared/care/messages.ts'
import { CARE_SETTINGS_KEY, defaultCareSettings, type CareSettings } from '../../shared/care/models.ts'
import type { StoredRecord } from '../../shared/storage.ts'
import { currentUserId, requireAuth } from '../auth.ts'
import * as db from '../db.ts'
import { runTick } from '../workers.ts'
import { careEnv, logNotification, sendDiscordWebhook, serverDelivery } from './delivery.ts'
import { appAllowed } from '../appAccess.ts'

/** The engine's view of one account's data in MariaDB. */
function userRepo(user: db.UserRow): CareRepo {
  const userId = user.id
  const careApp = (collection: string) =>
    collection.startsWith('reminder')
      ? 'reminders'
      : collection === 'routines'
        ? 'routines'
        : collection.startsWith('med')
          ? 'medications'
          : collection.startsWith('appt') || collection === 'appointments'
            ? 'appointments'
            : collection.startsWith('goal')
              ? 'goals'
              : 'wellbeing'
  return {
    all: (collection) =>
      appAllowed(user, careApp(collection)) ? (db.getAll(userId, collection) as never) : Promise.resolve([]),
    put: (collection, records) => db.putMany(userId, collection, records as StoredRecord[]),
    kv: async (key) => {
      const value = await db.getKv<Partial<CareSettings>>(userId, key)
      return (
        key === CARE_SETTINGS_KEY
          ? {
              ...value,
              ...(!appAllowed(user, 'wellbeing') && { notifyCheckIn: false }),
              ...(!appAllowed(user, 'medications') && { weeklySummary: false }),
            }
          : value
      ) as never
    },
    setKv: (key, value) => db.setKv(userId, key, value),
  }
}

let running = false

async function tick() {
  if (running) return console.warn('[care] skipping tick: previous tick still running')
  running = true
  try {
    for (const user of (await db.listAllUsers()).filter((u) => !u.disabled_at)) {
      try {
        await runCareTick(userRepo(user), serverDelivery(user.id), user.username, Date.now(), careEnv)
      } catch (error) {
        console.error(`[care] tick failed for ${user.username}`, error)
      }
    }
  } finally {
    running = false
  }
}

/** Runs reminders for every account in the background (set CARE_WORKER=false to disable). */
export function startCareWorker() {
  if (process.env.CARE_WORKER === 'false') return
  runTick('care', tick)
  setInterval(() => runTick('care', tick), careEnv.tickMs).unref()
  console.log(`[care] reminder worker running every ${careEnv.tickMs / 1000}s`)
}

const testHits = new Map<string, number[]>()

export const careRouter = Router()
careRouter.use(requireAuth)

careRouter.get('/status', (_req, res) => {
  const status: CareServerStatus = {
    worker: process.env.CARE_WORKER !== 'false',
    discordDm: careEnv.discordBotToken !== null,
  }
  res.json(status)
})

/** Fires a real test through the configured channels (5 per minute). */
careRouter.post('/test', async (_req, res) => {
  const userId = currentUserId(res)
  const recent = (testHits.get(userId) ?? []).filter((t) => Date.now() - t < 60_000)
  if (recent.length >= 5)
    return void res.status(429).json({ error: 'Too many test notifications. Try again in a minute.' })
  testHits.set(userId, [...recent, Date.now()])

  const settings: CareSettings = {
    ...defaultCareSettings(),
    ...(((await db.getOne(userId, 'kv', CARE_SETTINGS_KEY))?.value as Partial<CareSettings>) ?? {}),
  }
  const user = await db.findUserById(userId)
  const name = user?.username ?? 'there'
  const results: CareTestResult[] = []
  if (settings.notifyDiscord && settings.discordWebhookUrl) {
    try {
      await sendDiscordWebhook(settings.discordWebhookUrl, formatTestMessage(name))
      results.push({ channel: 'DISCORD', ok: true })
    } catch (error) {
      results.push({ channel: 'DISCORD', ok: false, error: (error as Error).message })
    }
  }
  if (results.length === 0)
    return void res.status(400).json({ error: 'Enable Discord notifications and add a webhook URL.' })
  for (const r of results) {
    await logNotification(userId, {
      channel: r.channel,
      type: 'TEST',
      subject: 'Test notification',
      status: r.ok ? 'SUCCESS' : 'FAILED',
      attempts: 1,
      error: r.error ?? null,
    })
  }
  res.json({ results })
})
