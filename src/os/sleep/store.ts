import { dayKey } from '@shared/care/stats'
import { getZonedParts } from '@shared/care/timezone'
import { uid } from '@/lib/id'
import { checkInStore } from '@/os/care/stores'
import type { BaseRecord } from '@/os/personal/models'
import { createRecordStore } from '@/os/personal/recordStore'

export type SleepLog = BaseRecord & {
  bedtimeAt: number
  wakeAt: number | null
  day: string | null
  timezone: string
  quality: number | null
}

export type CompletedSleepLog = SleepLog & { wakeAt: number; day: string }

export const sleepStore = createRecordStore<SleepLog>('sleeplogs', () => ({
  bedtimeAt: Date.now(),
  wakeAt: null,
  day: null,
  timezone: 'UTC',
  quality: null,
}))

export const isCompletedSleep = (log: SleepLog): log is CompletedSleepLog => log.wakeAt !== null && log.day !== null

export function sleepLogForDay(logs: SleepLog[], day: string): CompletedSleepLog | undefined {
  let latest: CompletedSleepLog | undefined
  for (const log of logs) {
    if (log.day === day && isCompletedSleep(log) && (!latest || log.modified > latest.modified)) latest = log
  }
  return latest
}

export async function logBedtime(bedtimeAt: number, timezone: string): Promise<SleepLog> {
  if (sleepStore.getState().items.some((log) => !isCompletedSleep(log))) {
    throw new Error('Bedtime is already recorded. Finish the open log first.')
  }
  const record: SleepLog = {
    id: uid(),
    created: bedtimeAt,
    modified: bedtimeAt,
    bedtimeAt,
    wakeAt: null,
    day: null,
    timezone,
    quality: null,
  }
  await sleepStore.commit({ record })
  return record
}

export async function saveSleepTimes({
  id,
  bedtimeAt,
  wakeAt,
  timezone,
}: {
  id?: string
  bedtimeAt: number
  wakeAt: number
  timezone: string
}): Promise<CompletedSleepLog> {
  const now = Date.now()
  if (!Number.isFinite(bedtimeAt) || !Number.isFinite(wakeAt) || wakeAt <= bedtimeAt) {
    throw new Error('Wake-up must be after bedtime. Check both dates and times.')
  }
  if (wakeAt > now) throw new Error('Choose a wake-up time that has already passed.')

  const existing = id ? sleepStore.get(id) : undefined
  if (id && !existing) throw new Error('This sleep log was deleted. Open a new log to enter these times.')
  const day = dayKey(getZonedParts(new Date(wakeAt), timezone))
  if (day !== existing?.day && sleepLogForDay(sleepStore.getState().items, day)) {
    throw new Error('A sleep log already exists for this wake date. Edit that log to correct its times.')
  }

  const record: CompletedSleepLog = {
    id: id ?? uid(),
    created: existing?.created ?? now,
    modified: now,
    bedtimeAt,
    wakeAt,
    day,
    timezone,
    quality: existing?.quality ?? null,
  }
  await sleepStore.commit({ record })
  return record
}

/** An existing Wellbeing check-in owns the rating for its wake date. */
export async function rateSleep(id: string, quality: number | null, shareWithWellbeing: boolean): Promise<void> {
  if (quality !== null && (!Number.isInteger(quality) || quality < 1 || quality > 5)) {
    throw new Error('Choose a rating from 1 to 5.')
  }
  const log = sleepStore.get(id)
  if (!log || !isCompletedSleep(log)) throw new Error('Finish logging this night before rating it.')
  const modified = Date.now()
  const checkIn = shareWithWellbeing ? checkInStore.getState().items.find((entry) => entry.day === log.day) : undefined
  if (checkIn) {
    await checkInStore.commit({ record: { ...checkIn, sleep: quality, modified } })
  } else {
    await sleepStore.commit({ record: { ...log, quality, modified } })
  }
}
