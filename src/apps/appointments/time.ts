export { toLocalInput, fromLocalInput, formatRelative } from '@/lib/time'

/** MedReminder's offsetLabel. */
export function offsetLabel(minutes: number): string {
  if (minutes === 0) return 'At start time'
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'} before`
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'} before`
  return `${minutes} min before`
}

/** Reminder presets offered in the form (MedReminder's choices plus a few common ones). */
export const OFFSET_PRESETS = [7 * 1440, 2 * 1440, 1440, 120, 60, 30, 15, 0]

/** MedReminder's limits: at most 6 reminders, each at most 14 days before. */
export const MAX_OFFSETS = 6
export const MAX_OFFSET_MINUTES = 14 * 1440
