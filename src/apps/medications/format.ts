import type { Medication } from '@shared/care/models'
import { daysOfSupply, estimateDailyDoses } from '@shared/care/refill'
import { describeSchedule } from '@shared/care/schedule'
import { dayKey } from '@shared/care/stats'
import { getZonedParts, zonedTimeToUtc } from '@shared/care/timezone'
import { careTimezone } from '@/os/care/services'
import { toLocalInput, fromLocalInput } from '@/lib/time'

export { formatRelative } from '@/lib/time'

/** "Oct 6, 2026, 8:00 AM" in the care timezone. */
export function formatDateTime(ms: number | null | undefined): string {
  if (ms == null) return '-'
  return new Intl.DateTimeFormat(undefined, {
    timeZone: careTimezone(),
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms))
}

export function formatTime(ms: number | null | undefined): string {
  if (ms == null) return '-'
  return new Intl.DateTimeFormat(undefined, { timeZone: careTimezone(), hour: 'numeric', minute: '2-digit' }).format(
    new Date(ms),
  )
}

/** YYYY-MM-DD of an instant in the care timezone (for date inputs). */
export const toDayInput = (ms: number | null) => (ms == null ? '' : dayKey(getZonedParts(new Date(ms), careTimezone())))

/** Start (00:00) or end (23:59:59) of a YYYY-MM-DD day in the care timezone. */
export function fromDayInput(day: string, end = false): number | null {
  if (!day) return null
  const [y, m, d] = day.split('-').map(Number)
  const start = zonedTimeToUtc(y, m, d, 0, 0, careTimezone()).getTime()
  return end ? zonedTimeToUtc(y, m, d, 23, 59, careTimezone()).getTime() + 59_999 : start
}

/** "YYYY-MM-DDTHH:mm" in the care timezone, for datetime-local inputs. */
export function toDatetimeInput(ms: number): string {
  return toLocalInput(ms, careTimezone())
}

export function fromDatetimeInput(value: string): number | null {
  return fromLocalInput(value, careTimezone())
}

/** "30 min", "2 h", "1 h 30 min" */
export function formatGap(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`
}

export const scheduleText = (med: Medication) => {
  const text = describeSchedule({
    kind: med.scheduleKind,
    times: med.times,
    daysOfWeek: med.daysOfWeek,
    daysOfMonth: med.daysOfMonth,
    intervalMinutes: med.intervalMinutes,
    cronExpression: med.cronExpression,
  })
  return med.scheduleKind === 'AS_NEEDED' && med.minIntervalMinutes
    ? `${text}, max once every ${formatGap(med.minIntervalMinutes)}`
    : text
}

export type Supply = { label: string; low: boolean; empty: boolean; daysLeft: number | null }

/** Supply badge, same rule as MedReminder: days-left estimate, or a raw count for unknown cadence. */
export function supplyInfo(med: Medication): Supply | null {
  if (med.quantityRemaining === null) return null
  const daysLeft = daysOfSupply(
    med.quantityRemaining,
    med.quantityPerDose,
    estimateDailyDoses({
      kind: med.scheduleKind,
      times: med.times,
      daysOfWeek: med.daysOfWeek,
      daysOfMonth: med.daysOfMonth,
      intervalMinutes: med.intervalMinutes,
    }),
  )
  const low =
    daysLeft !== null
      ? daysLeft <= med.refillThresholdDays
      : med.quantityRemaining <= med.refillThresholdDays * med.quantityPerDose
  return {
    label: daysLeft !== null ? `~${daysLeft}d supply` : `${med.quantityRemaining} left`,
    low,
    empty: med.quantityRemaining <= 0,
    daysLeft,
  }
}

export const DOSE_TONE: Record<string, string> = {
  TAKEN: 'bg-emerald-500/15 text-emerald-500',
  SKIPPED: 'bg-amber-500/15 text-amber-500',
  SNOOZED: 'bg-hover text-muted',
  MISSED: 'bg-red-500/15 text-red-400',
}
