import { getZonedParts, zonedTimeToUtc } from '@shared/care/timezone'
import { dayKey } from '@shared/care/stats'

/** Epoch ms to a datetime-local value in the selected timezone. */
export function toLocalInput(ms: number, timeZone: string): string {
  const parts = getZonedParts(new Date(ms), timeZone)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${dayKey(parts)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

/** Interpret a datetime-local value as wall-clock time in the selected timezone. */
export function fromLocalInput(value: string, timeZone: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null
  const [, year, month, day, hour, minute] = match.map(Number)
  return zonedTimeToUtc(year, month, day, hour, minute, timeZone).getTime()
}

/** "in 25 min", "2 h ago", "in 3 days". */
export function formatRelative(ms: number | null | undefined, now = Date.now()): string {
  if (ms == null) return '-'
  const diff = ms - now
  const minutes = Math.round(Math.abs(diff) / 60_000)
  const hours = Math.round(minutes / 60)
  const days = Math.round(hours / 24)
  if (minutes < 1) return 'now'
  const text = minutes < 60 ? `${minutes} min` : hours < 24 ? `${hours} h` : `${days} day${days === 1 ? '' : 's'}`
  return diff >= 0 ? `in ${text}` : `${text} ago`
}

/** Compact notification age, switching to a local date after one day. */
export function notificationTime(time: number, now: number): string {
  const seconds = Math.round((now - time) / 1000)
  if (seconds < 60) return 'now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  return new Date(time).toLocaleDateString()
}
