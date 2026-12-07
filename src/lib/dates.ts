import type { DateString } from '@/os/personal/models'

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date of a timestamp as YYYY-MM-DD. */
export function toDateString(time: number | Date = Date.now()): DateString {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const today = () => toDateString()

/** Midnight (local) of a YYYY-MM-DD date. */
export function fromDateString(date: DateString): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function formatDay(
  date: DateString,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
) {
  return fromDateString(date).toLocaleDateString(undefined, options)
}

export function addDays(date: DateString, days: number): DateString {
  const d = fromDateString(date)
  d.setDate(d.getDate() + days)
  return toDateString(d)
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: DateString, b: DateString): number {
  return Math.round((fromDateString(b).getTime() - fromDateString(a).getTime()) / 86_400_000)
}

/** "today", "yesterday", "3 days ago", "2 months ago", "4 years ago". */
export function relativeDay(date: DateString, now: DateString = today()): string {
  const days = daysBetween(date, now)
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days === -1) return 'tomorrow'
  const future = days < 0
  const abs = Math.abs(days)
  const [n, unit] =
    abs < 30 ? [abs, 'day'] : abs < 365 ? [Math.floor(abs / 30), 'month'] : [Math.floor(abs / 365), 'year']
  const text = `${n} ${unit}${n === 1 ? '' : 's'}`
  return future ? `in ${text}` : `${text} ago`
}
