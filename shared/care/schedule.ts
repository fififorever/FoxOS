// Schedule engine — computes the next occurrence of a medication
// schedule after a given instant. This is the Discord-decoupled
// evolution of the legacy bot's reminderSchedule.ts / getNextReminderDate.
//
// Supported schedule kinds:
//   DAILY    — one or more HH:mm times, every day
//   WEEKLY   — HH:mm times on selected weekdays (0=Sun..6=Sat)
//   MONTHLY  — HH:mm times on selected days of the month (1..31; days past
//              a month's end clamp to its last day, so 31 = "last day")
//   INTERVAL  — every N minutes from the previous occurrence
//   CRON      — full cron expression, evaluated in the user's timezone
//   AS_NEEDED — PRN: no occurrences, doses are logged ad hoc

import parser from 'cron-parser'
import { addCalendarDays, getZonedParts, zonedTimeToUtc } from './timezone.ts'

export type ScheduleKind = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'INTERVAL' | 'CRON' | 'AS_NEEDED'

export interface MedicationSchedule {
  kind: ScheduleKind
  /** HH:mm strings, used by DAILY, WEEKLY and MONTHLY */
  times: string[]
  /** 0 (Sun) - 6 (Sat), used by WEEKLY */
  daysOfWeek: number[]
  /** 1 - 31, used by MONTHLY */
  daysOfMonth: number[]
  /** minutes between doses, used by INTERVAL */
  intervalMinutes: number | null
  /** cron expression, used by CRON */
  cronExpression: string | null
  /** IANA timezone the schedule is interpreted in */
  timezone: string
  /** optional bounds (inclusive start, inclusive end) */
  startDate?: Date | null
  endDate?: Date | null
}

function parseTime(time: string): { hour: number; minute: number } {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return { hour, minute }
}

/**
 * Candidate instants for the given times on the calendar day that
 * `dayParts` falls on, expressed in UTC.
 */
function candidatesForDay(dayParts: ReturnType<typeof getZonedParts>, times: string[], timezone: string): Date[] {
  return times
    .map((time) => {
      const { hour, minute } = parseTime(time)
      return zonedTimeToUtc(dayParts.year, dayParts.month, dayParts.day, hour, minute, timezone)
    })
    .sort((a, b) => a.getTime() - b.getTime())
}

function nextDailyOccurrence(schedule: MedicationSchedule, after: Date): Date | null {
  if (schedule.times.length === 0) return null
  let dayParts = getZonedParts(after, schedule.timezone)

  // Today, then tomorrow — the first candidate strictly after `after` wins.
  for (let dayOffset = 0; dayOffset < 2; dayOffset++) {
    const candidates = candidatesForDay(dayParts, schedule.times, schedule.timezone)
    const next = candidates.find((candidate) => candidate > after)
    if (next) return next
    dayParts = addCalendarDays(dayParts, 1)
  }
  return null
}

function nextWeeklyOccurrence(schedule: MedicationSchedule, after: Date): Date | null {
  if (schedule.times.length === 0 || schedule.daysOfWeek.length === 0) return null
  const wanted = new Set(schedule.daysOfWeek)
  let dayParts = getZonedParts(after, schedule.timezone)

  // Scan up to 8 days so we always wrap around the week.
  for (let dayOffset = 0; dayOffset < 8; dayOffset++) {
    if (wanted.has(dayParts.weekday)) {
      const candidates = candidatesForDay(dayParts, schedule.times, schedule.timezone)
      const next = candidates.find((candidate) => candidate > after)
      if (next) return next
    }
    dayParts = addCalendarDays(dayParts, 1)
  }
  return null
}

function daysInMonth(year: number, month: number): number {
  // month is 1-12; day 0 of the following month is this month's last day.
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function nextMonthlyOccurrence(schedule: MedicationSchedule, after: Date): Date | null {
  if (schedule.times.length === 0 || schedule.daysOfMonth.length === 0) return null
  const startParts = getZonedParts(after, schedule.timezone)

  // This month, then next month — with clamping there is always an
  // occurrence within that window.
  for (let monthOffset = 0; monthOffset < 2; monthOffset++) {
    const zeroBased = startParts.month - 1 + monthOffset
    const year = startParts.year + Math.floor(zeroBased / 12)
    const month = (zeroBased % 12) + 1
    const lastDay = daysInMonth(year, month)

    const days = [...new Set(schedule.daysOfMonth.map((day) => Math.min(day, lastDay)))].sort((a, b) => a - b)
    const candidates = days
      .flatMap((day) =>
        schedule.times.map((time) => {
          const { hour, minute } = parseTime(time)
          return zonedTimeToUtc(year, month, day, hour, minute, schedule.timezone)
        }),
      )
      .sort((a, b) => a.getTime() - b.getTime())

    const next = candidates.find((candidate) => candidate > after)
    if (next) return next
  }
  return null
}

function nextIntervalOccurrence(schedule: MedicationSchedule, after: Date): Date | null {
  if (!schedule.intervalMinutes || schedule.intervalMinutes <= 0) return null
  return new Date(after.getTime() + schedule.intervalMinutes * 60_000)
}

function nextCronOccurrence(schedule: MedicationSchedule, after: Date): Date | null {
  if (!schedule.cronExpression) return null
  try {
    const interval = parser.parseExpression(schedule.cronExpression, {
      currentDate: after,
      tz: schedule.timezone,
    })
    return interval.next().toDate()
  } catch {
    return null
  }
}

/**
 * Next occurrence of `schedule` strictly after `after`, or null when the
 * schedule has no future occurrence (past its end date, invalid, etc.).
 */
export function getNextOccurrence(schedule: MedicationSchedule, after = new Date()): Date | null {
  // Never schedule before the start date: fast-forward `after`.
  let effectiveAfter = after
  if (schedule.startDate && schedule.startDate > after) {
    // One millisecond before the start makes an occurrence exactly at
    // the start date eligible.
    effectiveAfter = new Date(schedule.startDate.getTime() - 1)
  }

  let next: Date | null
  switch (schedule.kind) {
    case 'DAILY':
      next = nextDailyOccurrence(schedule, effectiveAfter)
      break
    case 'WEEKLY':
      next = nextWeeklyOccurrence(schedule, effectiveAfter)
      break
    case 'MONTHLY':
      next = nextMonthlyOccurrence(schedule, effectiveAfter)
      break
    case 'INTERVAL':
      next = nextIntervalOccurrence(schedule, effectiveAfter)
      break
    case 'CRON':
      next = nextCronOccurrence(schedule, effectiveAfter)
      break
    case 'AS_NEEDED':
      next = null
      break
  }

  if (!next) return null
  if (schedule.endDate && next > schedule.endDate) return null
  return next
}

export function isValidCronExpression(expression: string): boolean {
  try {
    parser.parseExpression(expression)
    return true
  } catch {
    return false
  }
}

/** Human-readable summary of a schedule, for UI and notifications. */
function ordinal(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

export function describeSchedule(schedule: {
  kind: ScheduleKind
  times: string[]
  daysOfWeek: number[]
  daysOfMonth?: number[]
  intervalMinutes: number | null
  cronExpression: string | null
}): string {
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  switch (schedule.kind) {
    case 'DAILY':
      return `Daily at ${schedule.times.join(', ')}`
    case 'WEEKLY': {
      const days = schedule.daysOfWeek.map((d) => DAY_NAMES[d] ?? '?').join(', ')
      return `${days} at ${schedule.times.join(', ')}`
    }
    case 'MONTHLY': {
      const days = [...(schedule.daysOfMonth ?? [])]
        .sort((a, b) => a - b)
        .map(ordinal)
        .join(', ')
      return `Monthly on the ${days} at ${schedule.times.join(', ')}`
    }
    case 'INTERVAL': {
      const minutes = schedule.intervalMinutes ?? 0
      if (minutes % 1440 === 0) return `Every ${minutes / 1440} day(s)`
      if (minutes % 60 === 0) return `Every ${minutes / 60} hour(s)`
      return `Every ${minutes} minute(s)`
    }
    case 'CRON':
      return `Cron: ${schedule.cronExpression ?? ''}`
    case 'AS_NEEDED':
      return 'As needed'
  }
}
