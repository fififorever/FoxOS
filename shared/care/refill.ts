// Supply-tracking math shared by the API serializer and the worker's
// refill-reminder job.

import type { ScheduleKind } from './schedule.ts'

export interface ScheduleShape {
  kind: ScheduleKind
  times: string[]
  daysOfWeek: number[]
  daysOfMonth: number[]
  intervalMinutes: number | null
}

/**
 * Average doses per day implied by the schedule, or null when the cadence
 * is unknowable (CRON, AS_NEEDED) — those meds show a raw count instead
 * of a days-left estimate.
 */
export function estimateDailyDoses(schedule: ScheduleShape): number | null {
  switch (schedule.kind) {
    case 'DAILY':
      return schedule.times.length || null
    case 'WEEKLY':
      return (schedule.times.length * schedule.daysOfWeek.length) / 7 || null
    case 'MONTHLY':
      // 30.44 = average Gregorian month length
      return (schedule.times.length * schedule.daysOfMonth.length) / 30.44 || null
    case 'INTERVAL':
      return schedule.intervalMinutes ? 1440 / schedule.intervalMinutes : null
    default:
      return null
  }
}

/** Whole days of supply left, or null when the daily cadence is unknown. */
export function daysOfSupply(
  quantityRemaining: number,
  quantityPerDose: number,
  dailyDoses: number | null,
): number | null {
  if (dailyDoses === null || dailyDoses <= 0 || quantityPerDose <= 0) return null
  return Math.floor(quantityRemaining / (quantityPerDose * dailyDoses))
}
