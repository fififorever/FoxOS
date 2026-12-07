import {
  DEFAULT_WATER_PRESETS,
  formatNumber,
  fromBaseUnits,
  targetForDay,
  type GoalKind,
  type GoalPreset,
  type VolumeUnit,
} from '@shared/care/goals'
import type { Goal, GoalEntry } from '@shared/care/models'
import { dayKey } from '@shared/care/stats'
import { addCalendarDays, getZonedParts } from '@shared/care/timezone'
import { careTimezone, careToday } from '@/os/care/services'

export const GOAL_KIND_LABELS: Record<GoalKind, string> = { COUNT: 'Count', DURATION: 'Time', VOLUME: 'Volume' }
export const VOLUME_UNIT_LABELS: Record<VolumeUnit, string> = { ML: 'mL', CUP: 'cups', FL_OZ: 'fl oz' }

export { formatNumber } from '@shared/care/goals'

/** Preset button text: "+10" for counts and minutes, the container name for volumes. */
export function presetButtonLabel(preset: GoalPreset, goal: Pick<Goal, 'kind'>): string {
  if (goal.kind === 'VOLUME') return preset.label
  return preset.label || `+${formatNumber(preset.amount)}`
}

export interface GoalTemplate {
  id: string
  label: string
  name: string
  category: string
  kind: GoalKind
  unitLabel: string
  volumeUnit: VolumeUnit | null
  /** display units */
  target: number
  /** base units */
  presets: GoalPreset[]
  reminderTimes: string[]
}

export const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    id: 'water',
    label: '💧 Water',
    name: 'Water',
    category: 'Hydration',
    kind: 'VOLUME',
    unitLabel: '',
    volumeUnit: 'CUP',
    target: 10,
    presets: DEFAULT_WATER_PRESETS.map((preset) => ({ ...preset })),
    reminderTimes: ['10:00', '13:00', '16:00', '19:00'],
  },
]

/** Today's target, progress and met state for a goal. */
export function goalToday(goal: Goal, entries: GoalEntry[], day = careToday()) {
  const target = targetForDay(goal.targets, day)
  const todays = entries.filter((e) => e.goalId === goal.id && e.day === day)
  const progress = todays.reduce((sum, e) => sum + e.amount, 0)
  return { target, progress, met: target !== null && progress >= target, entries: todays }
}

export type GoalHistoryDay = { day: string; target: number | null; progress: number; met: boolean }

/** Per-day totals, oldest first, including days with no entries (MedReminder's /goals/:id/history). */
export function goalHistory(goal: Goal, entries: GoalEntry[], days: number): GoalHistoryDay[] {
  const todayParts = getZonedParts(new Date(), careTimezone())
  const keys = Array.from({ length: days }, (_, i) => dayKey(addCalendarDays(todayParts, i - days + 1)))
  const byDay = new Map<string, number>()
  for (const e of entries)
    if (e.goalId === goal.id && e.day >= keys[0]) byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.amount)
  return keys.map((day) => {
    const target = targetForDay(goal.targets, day)
    const progress = byDay.get(day) ?? 0
    return { day, target, progress, met: target !== null && progress >= target }
  })
}

/** Goals grouped by category, uncategorized first, keeping sortOrder within groups. */
export function groupByCategory(goals: Goal[]): Array<[string, Goal[]]> {
  const groups = new Map<string, Goal[]>()
  for (const goal of goals) groups.set(goal.category, [...(groups.get(goal.category) ?? []), goal])
  return [...groups.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0))
}

export const bySortOrder = (a: Goal, b: Goal) => a.sortOrder - b.sortOrder || a.created - b.created

export const displayAmount = (amount: number, goal: Goal) => formatNumber(fromBaseUnits(amount, goal))

export function formatDayLabel(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}
