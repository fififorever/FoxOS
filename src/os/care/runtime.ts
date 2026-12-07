import { runCareTick, type CareCollection, type CareDelivery, type CareRepo, type Outgoing } from '@shared/care/engine'
import type { NotificationLog } from '@shared/care/models'
import { uid } from '@/lib/id'
import { getSettings } from '../settings/store'
import { kvFlush, kvGet, kvSet } from '../kv'
import { routineStore } from '../personal/stores'
import { reminderStore } from '../reminders/store'
import { launchApp } from '../launch'
import { notify } from '../notifications/store'
import { persist, storage } from '../storage'
import { medLogStore, medStateStore, notificationLogStore } from './stores'
import { useCareSettings } from './services'
import { canUseApp } from '../auth'

const TICK_MS = 30_000
const SEEN_KEY = 'care.noticesSeenAt'

/** Shows reminder-engine notifications the user hasn't seen yet as desktop toasts. */
function showNewNotices() {
  const seen = kvGet<number>(SEEN_KEY, 0)
  // After a long time away, only surface the last day's reminders (not a backlog).
  const since = Math.max(seen, Date.now() - 24 * 60 * 60_000)
  const fresh = notificationLogStore
    .getState()
    .items.filter((n) => n.channel === 'FOXOS' && n.status === 'SUCCESS' && n.createdAt > since)
    .sort((a, b) => a.createdAt - b.createdAt)
  if (!fresh.length) return
  kvSet(SEEN_KEY, fresh[fresh.length - 1].createdAt)
  for (const notice of fresh.slice(-4)) {
    const appId = APP_FOR_TYPE[notice.type]
    if (!canUseApp(appId)) continue
    notify({
      title: notice.subject,
      message: notice.message,
      icon: appId,
      duration: 12_000,
      action: { label: 'Open', run: () => launchApp(appId) },
    })
  }
}

const APP_FOR_TYPE: Record<NotificationLog['type'], string> = {
  MEDICATION_REMINDER: 'medications',
  MISSED_DOSE_FOLLOWUP: 'medications',
  MISSED_DOSE_LOGGED: 'medications',
  REFILL_DUE: 'medications',
  WEEKLY_SUMMARY: 'medications',
  APPOINTMENT_REMINDER: 'appointments',
  CHECK_IN_REMINDER: 'wellbeing',
  GOAL_REMINDER: 'goals',
  ANIME_EPISODE: 'anime',
  ROUTINE_REMINDER: 'routines',
  REMINDER: 'reminders',
  TEST: 'settings',
}

/** Engine data access over the browser's storage driver (local mode only). */
const localRepo: CareRepo = {
  all: <T>(collection: CareCollection) => storage().getAll(collection) as Promise<T[]>,
  put: async (collection, records) => {
    await persist.put(collection, records as never)
    await persist.flush()
  },
  kv: async <T>(key: string) => kvGet<T | null>(key, null),
  setKv: async (key, value) => {
    kvSet(key, value, 0)
    await kvFlush()
  },
}

/** Local mode can only notify on this desktop; Discord needs the FoxOS server. */
const localDelivery: CareDelivery = {
  send: async (n: Outgoing, settings) => {
    if (!settings.notifyFoxOS) return
    const log: NotificationLog = {
      id: uid(),
      createdAt: Date.now(),
      channel: 'FOXOS',
      type: n.type,
      status: 'SUCCESS',
      subject: n.foxos.title,
      message: n.foxos.message,
      error: null,
      attempts: 1,
    }
    await persist.put('notificationlog', [log])
  },
}

async function sync() {
  // Pick up what the engine wrote: reminder state, MISSED logs and notifications.
  await Promise.all([medStateStore.refresh(), notificationLogStore.refresh(), medLogStore.refresh()])
  showNewNotices()
}

let running = false

async function tick() {
  if (running) return
  running = true
  try {
    if (storage().backend !== 'mariadb') {
      await medLogStore.flush()
      await routineStore.flush()
      await reminderStore.flush()
      await runCareTick(localRepo, localDelivery, getSettings().userName)
    }
    await sync()
  } catch (error) {
    console.error('Care tick failed', error)
  } finally {
    running = false
  }
}

/** Starts reminders for this session. In MariaDB mode the FoxOS server runs the engine. */
export function startCare(): () => void {
  useCareSettings.getState().load()
  void tick()
  const timer = setInterval(() => void tick(), TICK_MS)
  return () => clearInterval(timer)
}

/** Lets an app request an immediate refresh after it changed something. */
export const refreshCare = () => void tick()
