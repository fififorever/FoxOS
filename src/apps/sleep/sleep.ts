import { fromLocalInput, toLocalInput } from '@/lib/time'

export function formatSleepDuration(durationMs: number): string {
  const minutes = Math.round(durationMs / 60_000)
  if (minutes < 1) return '<1 min'
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  if (!hours) return `${minutes} min`
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`
}

/** Keep exact tap times when a form is saved without editing that field. */
export function readSleepTime(value: string, timezone: string, original: number | null = null): number | null {
  if (original !== null && toLocalInput(original, timezone) === value) return original
  const time = fromLocalInput(value, timezone)
  // A wall-clock time skipped by daylight saving (or an invalid date) cannot round-trip.
  return time !== null && Number.isFinite(time) && toLocalInput(time, timezone) === value ? time : null
}
