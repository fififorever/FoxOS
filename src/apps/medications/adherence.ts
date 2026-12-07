import type { MedicationLog } from '@shared/care/models'
import {
  dayKey,
  longestStreak,
  resilientStreak,
  startOfWeek,
  streakTier,
  summarizeWeek,
  type StreakTierId,
  type WeekSummary,
} from '@shared/care/stats'
import { addCalendarDays, getZonedParts, zonedTimeToUtc } from '@shared/care/timezone'

export type Adherence = {
  taken: number
  skipped: number
  missed: number
  streakDays: number
  streakTier: StreakTierId | null
  bestStreakDays: number
  bridgedDays: string[]
  graceAvailable: boolean
  week: WeekSummary
  windowDays: number
}

/** Port of MedReminder's GET /logs/adherence, computed over local records. */
export function computeAdherence(logs: MedicationLog[], timeZone: string, now = Date.now()): Adherence {
  const since = now - 30 * 86_400_000
  const recent = logs.filter((l) => l.takenAt >= since)
  const takenDays = logs
    .filter((l) => l.status === 'TAKEN')
    .map((l) => dayKey(getZonedParts(new Date(l.takenAt), timeZone)))
  const streak = resilientStreak(new Set(takenDays), new Date(now), timeZone)
  const weekStart = startOfWeek(new Date(now), timeZone).getTime()
  return {
    taken: recent.filter((l) => l.status === 'TAKEN').length,
    skipped: recent.filter((l) => l.status === 'SKIPPED').length,
    missed: recent.filter((l) => l.status === 'MISSED').length,
    streakDays: streak.current,
    streakTier: streakTier(streak.current)?.id ?? null,
    bestStreakDays: Math.max(longestStreak(takenDays), streak.current),
    bridgedDays: streak.bridgedDays,
    graceAvailable: streak.graceAvailable,
    week: summarizeWeek(
      recent.filter((l) => l.takenAt >= weekStart).map((l) => ({ status: l.status, takenAt: new Date(l.takenAt) })),
      timeZone,
    ),
    windowDays: 30,
  }
}

export type HeatmapDay = { date: string; taken: number; skipped: number; missed: number }

/** Port of GET /logs/heatmap: full Sunday-start weeks ending with this week, zeros filled in. */
export function computeHeatmap(
  logs: MedicationLog[],
  timeZone: string,
  weeksRequested: number,
  now = Date.now(),
): { days: HeatmapDay[]; weeks: number } {
  const weeks = Math.min(Math.max(Math.trunc(weeksRequested) || 12, 4), 26)
  const today = getZonedParts(new Date(now), timeZone)
  const start = addCalendarDays(today, -today.weekday - (weeks - 1) * 7)
  const since = zonedTimeToUtc(start.year, start.month, start.day, 0, 0, timeZone).getTime()
  const buckets = new Map<string, HeatmapDay>()
  for (const log of logs) {
    if (log.takenAt < since || log.status === 'SNOOZED') continue
    const key = dayKey(getZonedParts(new Date(log.takenAt), timeZone))
    const bucket = buckets.get(key) ?? { date: key, taken: 0, skipped: 0, missed: 0 }
    if (log.status === 'TAKEN') bucket.taken++
    else if (log.status === 'SKIPPED') bucket.skipped++
    else bucket.missed++
    buckets.set(key, bucket)
  }
  const days: HeatmapDay[] = []
  const todayKey = dayKey(today)
  for (let cursor = start; ; cursor = addCalendarDays(cursor, 1)) {
    const key = dayKey(cursor)
    days.push(buckets.get(key) ?? { date: key, taken: 0, skipped: 0, missed: 0 })
    if (key === todayKey) break
  }
  return { days, weeks }
}
