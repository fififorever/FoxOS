// Timezone helpers ported from the legacy Discord bot
// (src/api/src/utils/reminderSchedule.ts) and generalized. No external
// date library — Intl.DateTimeFormat does the heavy lifting so the
// bundle stays small and DST is handled by the platform.

export interface ZonedParts {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  second: number
  /** 0 (Sunday) - 6 (Saturday) in the target timezone */
  weekday: number
}

const TIME_FORMAT = /^([01]\d|2[0-3]):([0-5]\d)$/
const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

export function isValidReminderTime(reminderTime: string): boolean {
  return TIME_FORMAT.test(reminderTime)
}

export function isValidTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date())
    return true
  } catch {
    return false
  }
}

/** Wall-clock parts of `date` as seen in `timeZone`. */
export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(date)

  const values: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
    weekday: WEEKDAY_INDEX[values.weekday ?? ''] ?? 0,
  }
}

function getTimezoneOffsetMs(date: Date, timeZone: string): number {
  const parts = getZonedParts(date, timeZone)
  const localAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return localAsUtc - date.getTime()
}

/**
 * Convert a wall-clock time in `timeZone` to the UTC instant.
 * Two-pass offset guess handles DST transitions.
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const localAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0)
  const firstOffset = getTimezoneOffsetMs(new Date(localAsUtc), timeZone)
  const firstGuess = localAsUtc - firstOffset
  const secondOffset = getTimezoneOffsetMs(new Date(firstGuess), timeZone)
  return new Date(localAsUtc - secondOffset)
}

/** Add whole calendar days to zoned parts (keeps the wall-clock time). */
export function addCalendarDays(parts: ZonedParts, days: number): ZonedParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days, 12, 0, 0, 0))
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
    weekday: date.getUTCDay(),
  }
}

/** Format an instant for humans in a given timezone, e.g. "Jul 9, 2:30 PM". */
export function formatInTimezone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}
