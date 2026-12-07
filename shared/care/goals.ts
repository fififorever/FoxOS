// Daily goal helpers shared by the API and the worker. Pure functions over
// plain data, no prisma here. Amounts are always in a goal's base unit:
// COUNT = 1, DURATION = minutes, VOLUME = mL. Display conversion happens
// only at the edges (formatting and user input).

import { dayKey } from './stats.ts'
import type { ZonedParts } from './timezone.ts'

export type GoalKind = 'COUNT' | 'DURATION' | 'VOLUME'
export type VolumeUnit = 'ML' | 'CUP' | 'FL_OZ'

export interface GoalPreset {
  label: string
  amount: number
}

export interface GoalUnits {
  kind: GoalKind
  unitLabel: string
  volumeUnit: VolumeUnit | null
}

/** mL per display unit (US customary). */
export const ML_PER_VOLUME_UNIT: Record<VolumeUnit, number> = {
  ML: 1,
  CUP: 236.588,
  FL_OZ: 29.5735,
}

/** Upper bound for a single entry or target, per kind, in base units. */
export const MAX_GOAL_AMOUNT: Record<GoalKind, number> = {
  COUNT: 10_000,
  DURATION: 1_440,
  VOLUME: 20_000,
}

/** Starter containers for new water goals; fully editable afterwards. */
export const DEFAULT_WATER_PRESETS: GoalPreset[] = [
  { label: 'Jug', amount: 900 },
  { label: '½ Jug', amount: 450 },
  { label: 'Glass', amount: 250 },
]

/** Target in effect on `day`: the latest change on or before it, or null if none yet. */
export function targetForDay(targets: Array<{ amount: number; effectiveDay: string }>, day: string): number | null {
  let best: { amount: number; effectiveDay: string } | null = null
  for (const target of targets) {
    if (target.effectiveDay <= day && (!best || target.effectiveDay > best.effectiveDay)) {
      best = target
    }
  }
  return best ? best.amount : null
}

/** Convert a user-entered amount (in the goal's display unit) to base units. */
export function toBaseUnits(amount: number, goal: GoalUnits): number {
  if (goal.kind !== 'VOLUME') return amount
  return amount * ML_PER_VOLUME_UNIT[goal.volumeUnit ?? 'ML']
}

/** Convert a base-unit amount to the goal's display unit. */
export function fromBaseUnits(amount: number, goal: GoalUnits): number {
  if (goal.kind !== 'VOLUME') return amount
  return amount / ML_PER_VOLUME_UNIT[goal.volumeUnit ?? 'ML']
}

/** At most one decimal, no trailing ".0". */
export function formatNumber(value: number): string {
  return String(Math.round(value * 10) / 10)
}

export function goalUnitName(goal: GoalUnits): string {
  switch (goal.kind) {
    case 'COUNT':
      return goal.unitLabel
    case 'DURATION':
      return 'min'
    case 'VOLUME':
      return goal.volumeUnit === 'CUP' ? 'cups' : goal.volumeUnit === 'FL_OZ' ? 'fl oz' : 'mL'
  }
}

/** e.g. "10 situps", "6.5 min", "3.8 cups". */
export function formatGoalAmount(amount: number, goal: GoalUnits): string {
  return `${formatNumber(fromBaseUnits(amount, goal))} ${goalUnitName(goal)}`.trim()
}

/** e.g. "3.8 / 10 cups". */
export function formatGoalProgress(progress: number, target: number, goal: GoalUnits): string {
  return `${formatNumber(fromBaseUnits(progress, goal))} / ${formatGoalAmount(target, goal)}`
}

/**
 * Latest reminder slot at or before the local wall clock, as a fixed-width
 * "YYYY-MM-DD HH:mm" key (so plain string comparison orders slots), or null
 * when none of today's times has passed yet.
 */
export function latestPassedSlot(reminderTimes: string[], parts: ZonedParts): string | null {
  const now = `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
  const passed = reminderTimes.filter((time) => time <= now).sort()
  const latest = passed[passed.length - 1]
  return latest ? `${dayKey(parts)} ${latest}` : null
}

/**
 * Human hint for how much of a VOLUME goal is left, expressed in the
 * user's own containers, e.g. "about 2.3 Jugs to go". Returns null when
 * there's nothing useful to say (no presets, or nothing remaining).
 */
export function remainingInContainers(remainingMl: number, presets: GoalPreset[]): string | null {
  if (remainingMl <= 0) return null
  // Express the remainder in the largest container, which is the one people refill.
  const largest = presets.filter((p) => p.amount > 0).sort((a, b) => b.amount - a.amount)[0]
  if (!largest) return null
  const count = Math.round((remainingMl / largest.amount) * 10) / 10
  return `about ${count} ${largest.label}${count === 1 || largest.label.endsWith('s') ? '' : 's'} to go`
}
