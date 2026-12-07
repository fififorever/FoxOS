import { addDays } from '@/lib/dates'
import type { WorkoutLog } from '@/os/workouts/store'

/** Calendar buckets include rest days; incompatible units are never added together. */
export function workoutProgress(logs: WorkoutLog[], end: string, length: number, workoutId = '', unit = '') {
  const start = addDays(end, 1 - length)
  const selected = logs.filter(
    (log) =>
      log.day >= start &&
      log.day <= end &&
      (!workoutId || log.workoutId === workoutId) &&
      (!unit || log.unit === unit) &&
      Number.isFinite(log.amount) &&
      log.amount > 0 &&
      Number.isFinite(log.sets) &&
      log.sets > 0,
  )
  const days = Array.from({ length }, (_, i) => {
    const day = addDays(start, i)
    const entries = selected.filter((log) => log.day === day)
    return {
      day,
      sessions: entries.length,
      sets: entries.reduce((sum, log) => sum + log.sets, 0),
      volume: unit ? entries.reduce((sum, log) => sum + log.sets * log.amount, 0) : 0,
    }
  })
  return { days, selected, activeDays: days.filter((day) => day.sessions > 0).length }
}
