// Wellbeing scoring and day states, ported from MedReminder's web/lib/wellbeing.ts.
// A check-in's composite score uses mood plus whichever of sleep, energy and
// (inverted) anxiety were logged. Days are blank, logged, or neglected: a neglected
// day is one where a check-in reminder reached the user and nothing was recorded.

import type { CheckIn, NotificationLog } from '@shared/care/models'
import { dayKey } from '@shared/care/stats'
import { addCalendarDays, getZonedParts } from '@shared/care/timezone'

export const MOOD_FACES = ['😞', '😕', '😐', '🙂', '😄'] as const
export const MOOD_LABELS = ['Awful', 'Low', 'Okay', 'Good', 'Great'] as const
export const MOOD_WORDS = ['', 'awful', 'low', 'okay', 'good', 'great']

/** Continuous 1..5 composite, for plotting. Anxiety is inverted. */
export function wellbeingScore(checkIn: CheckIn): number {
  const parts = [checkIn.mood]
  if (checkIn.sleep !== null) parts.push(checkIn.sleep)
  if (checkIn.energy !== null) parts.push(checkIn.energy)
  if (checkIn.anxiety !== null) parts.push(6 - checkIn.anxiety)
  return parts.reduce((sum, n) => sum + n, 0) / parts.length
}

/** Rounded 1..5 composite, for faces, words and colour steps. */
export function wellbeingLevel(checkIn: CheckIn): 1 | 2 | 3 | 4 | 5 {
  return Math.min(5, Math.max(1, Math.round(wellbeingScore(checkIn)))) as 1 | 2 | 3 | 4 | 5
}

/** Neglect sits below the 1..5 range so the trend line visibly drops into the gap. */
export const NEGLECT_SCORE = 0
export const MAX_SCORE = 5

export type DayState =
  { kind: 'none' } | { kind: 'neglect' } | { kind: 'logged'; score: number; level: 1 | 2 | 3 | 4 | 5 }

export function plottedScore(state: DayState): number | null {
  if (state.kind === 'logged') return state.score
  if (state.kind === 'neglect') return NEGLECT_SCORE
  return null
}

/** A check-in always wins: answering late still counts. */
export function dayState(day: string, byDay: Map<string, CheckIn>, neglected: ReadonlySet<string>): DayState {
  const checkIn = byDay.get(day)
  if (checkIn) return { kind: 'logged', score: wellbeingScore(checkIn), level: wellbeingLevel(checkIn) }
  if (neglected.has(day)) return { kind: 'neglect' }
  return { kind: 'none' }
}

export type RangeStats = { logged: number; missed: number; average: number | null }

/** The average excludes neglect, so it only ever describes reported wellbeing. */
export function rangeStats(states: DayState[]): RangeStats {
  const scores = states.flatMap((s) => (s.kind === 'logged' ? [s.score] : []))
  return {
    logged: scores.length,
    missed: states.filter((s) => s.kind === 'neglect').length,
    average: scores.length ? scores.reduce((sum, n) => sum + n, 0) / scores.length : null,
  }
}

/** The last `count` calendar days in `timezone`, oldest first. */
export function lastDays(count: number, timezone: string, now = Date.now()): string[] {
  const today = getZonedParts(new Date(now), timezone)
  return Array.from({ length: count }, (_, i) => dayKey(addCalendarDays(today, i - (count - 1))))
}

export function prettyDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * Days a check-in reminder actually reached the user. Only SUCCESS rows count: a failed
 * delivery was never seen, and rows only exist from when reminders were switched on, so
 * neglect is never applied retroactively.
 */
export function promptedDayKeys(logs: NotificationLog[], timezone: string): string[] {
  const keys = logs
    .filter((l) => l.type === 'CHECK_IN_REMINDER' && l.status === 'SUCCESS')
    .map((l) => dayKey(getZonedParts(new Date(l.createdAt), timezone)))
  return [...new Set(keys)].sort()
}
