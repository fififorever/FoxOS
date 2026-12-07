// Adherence statistics helpers shared by the API (adherence/heatmap
// endpoints) and the worker (weekly summary job). Pure functions over
// plain data — no prisma here.

import { addCalendarDays, getZonedParts, zonedTimeToUtc, type ZonedParts } from './timezone.ts'

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Calendar-day bucket key ("YYYY-MM-DD") for zoned wall-clock parts. */
export function dayKey(parts: ZonedParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

/** UTC instant of Monday 00:00 of the current week in `timeZone`. */
export function startOfWeek(now: Date, timeZone: string): Date {
  const parts = getZonedParts(now, timeZone)
  const monday = addCalendarDays(parts, -((parts.weekday + 6) % 7))
  return zonedTimeToUtc(monday.year, monday.month, monday.day, 0, 0, timeZone)
}

export interface WeekSummary {
  taken: number
  skipped: number
  missed: number
  /** weekday name with the most taken doses, null when nothing was taken */
  bestDay: string | null
}

export function summarizeWeek(logs: Array<{ status: string; takenAt: Date }>, timeZone: string): WeekSummary {
  let taken = 0
  let skipped = 0
  let missed = 0
  const takenPerWeekday = new Array<number>(7).fill(0)

  for (const log of logs) {
    if (log.status === 'TAKEN') {
      taken += 1
      takenPerWeekday[getZonedParts(log.takenAt, timeZone).weekday] += 1
    } else if (log.status === 'SKIPPED') {
      skipped += 1
    } else if (log.status === 'MISSED') {
      missed += 1
    }
  }

  const max = Math.max(...takenPerWeekday)
  const bestDay = max > 0 ? WEEKDAY_NAMES[takenPerWeekday.indexOf(max)] : null
  return { taken, skipped, missed, bestDay }
}

/** Longest run of consecutive calendar days among `dayKeys` (any order, dupes ok). */
export function longestStreak(dayKeys: Iterable<string>): number {
  const sorted = [...new Set(dayKeys)].sort()
  let best = 0
  let run = 0
  let previousMs: number | null = null

  for (const key of sorted) {
    const [year, month, day] = key.split('-').map(Number)
    const ms = Date.UTC(year, month - 1, day)
    run = previousMs !== null && ms - previousMs === 86_400_000 ? run + 1 : 1
    if (run > best) best = run
    previousMs = ms
  }
  return best
}

// ── Resilient streaks (grace-based) ───────────────────────────────────────
//
// The strict current streak walks backward over the set of days with a
// TAKEN log and stops at the first gap. A resilient streak forgives an
// occasional single missed day: it *bridges* the gap so the streak keeps
// going, but the bridged day is flagged so the UI can show it openly as a
// held/rest day — held, never faked. Bridging is rate-limited so it can't
// be used to sustain an every-other-day pattern.

/** At most one bridge per rolling 7-day span of the walk. */
const GRACE_MIN_GAP = 7

export interface ResilientStreak {
  /** calendar-day span you've kept going (includes bridged days) */
  current: number
  /** dayKeys grace is currently holding — the UI marks these as "held" */
  bridgedDays: string[]
  /** bridges consumed within the current streak */
  graceUsed: number
  /** whether a bridge could be used right now (none in the last 7 days) */
  graceAvailable: boolean
}

/**
 * Current streak with single-day grace bridging.
 *
 * A day counts if it's in `takenDays`. An unlogged *today* is never a miss
 * (we start from yesterday). A single missed day is bridged — counting
 * toward the span and flagged in `bridgedDays` — only when the day before
 * it also counts and no bridge was used in the trailing 7 days. Two missed
 * days in a row are never bridged: the streak ends there (a clean pause,
 * not a failure).
 */
export function resilientStreak(takenDays: Set<string>, now: Date, timeZone: string): ResilientStreak {
  let cursor = getZonedParts(now, timeZone)
  // Leading edge: an unlogged today is not a miss yet.
  if (!takenDays.has(dayKey(cursor))) cursor = addCalendarDays(cursor, -1)

  let current = 0
  let graceUsed = 0
  let dayIndex = 0 // steps taken backward from the leading edge
  let lastBridgeIndex = Number.NEGATIVE_INFINITY
  const bridgedDays: string[] = []

  for (;;) {
    const key = dayKey(cursor)
    if (takenDays.has(key)) {
      current += 1
      cursor = addCalendarDays(cursor, -1)
      dayIndex += 1
      continue
    }
    // Missed day — bridge a single gap between two real days, but only if
    // no bridge was used within the trailing 7-day span.
    const prevCounts = takenDays.has(dayKey(addCalendarDays(cursor, -1)))
    const withinCooldown = dayIndex - lastBridgeIndex < GRACE_MIN_GAP
    if (prevCounts && !withinCooldown) {
      current += 1 // held day counts toward the span…
      bridgedDays.push(key) // …but is flagged so the UI shows it as held
      graceUsed += 1
      lastBridgeIndex = dayIndex
      cursor = addCalendarDays(cursor, -1)
      dayIndex += 1
      continue
    }
    break // genuine end of the current streak
  }

  return {
    current,
    bridgedDays,
    graceUsed,
    graceAvailable: dayIndex - lastBridgeIndex >= GRACE_MIN_GAP,
  }
}

// ── Evolving streak tiers ──────────────────────────────────────────────────
//
// The streak badge evolves through named stages as the streak grows.
// Thresholds live here (server truth, shared by the web card and the
// weekly recap); emoji and styling live in the presentation layers.

export type StreakTierId = 'spark' | 'seedling' | 'ember' | 'flame' | 'bonfire' | 'blaze' | 'inferno' | 'phoenix'

export interface StreakTier {
  id: StreakTierId
  minDays: number
}

/** Ascending by minDays. */
export const STREAK_TIERS: StreakTier[] = [
  { id: 'spark', minDays: 1 },
  { id: 'seedling', minDays: 3 },
  { id: 'ember', minDays: 7 },
  { id: 'flame', minDays: 14 },
  { id: 'bonfire', minDays: 30 },
  { id: 'blaze', minDays: 60 },
  { id: 'inferno', minDays: 100 },
  { id: 'phoenix', minDays: 365 },
]

/** Highest tier reached for a streak of `days`, or null when there's no streak. */
export function streakTier(days: number): StreakTier | null {
  let reached: StreakTier | null = null
  for (const tier of STREAK_TIERS) {
    if (days >= tier.minDays) reached = tier
    else break
  }
  return reached
}

// ── Cosmetic / identity rewards (computed-only) ────────────────────────────
//
// Rewards are derived on read from data we already load — no writes, no
// cron, no earnedAt bookkeeping. Every predicate is forgiving: none require
// perfect performance, and some deliberately reward missing and coming back.

export interface Reward {
  id: string
  name: string
  kind: 'keepsake' | 'theme' | 'title'
}

export interface RewardInputs {
  /** distinct calendar days with a TAKEN log */
  takenDayCount: number
  /** distinct days with any activity (a dose or a check-in) */
  activeDayCount: number
  /** best resilient current streak reached */
  bestResilientStreak: number
  /** a TAKEN day preceded by a ≥2-day gap, with earlier activity */
  hasReturnAfterGap: boolean
  /** number of check-ins recorded */
  checkInCount: number
  /** distinct mood values (1..5) used across check-ins */
  distinctMoodLevels: number
  /** calendar weeks (Monday-start) with ≥3 taken days */
  weeksWithThreePlus: number
  /** distinct calendar months (YYYY-MM) with a taken dose */
  distinctMonths: number
  /** a check-in recorded after a neglected (prompted-but-skipped) day */
  hasReturnAfterNeglect: boolean
  /** a check-in logged with mood 1 or 2 — a hard day recorded, not hidden */
  hardDayLogged: boolean
  /** most check-ins inside any rolling 14-day span */
  bestCheckInRhythm: number
  /** check-ins carrying a written note */
  noteCount: number
  /** check-ins where sleep was rated */
  sleepLoggedCount: number
  /** at least one check-in with mood, sleep, energy, and anxiety all rated */
  hasCompleteCheckIn: boolean
  /** saved coping strategies */
  strategyCount: number
  /** distinct calendar months (YYYY-MM) containing a check-in */
  checkInMonths: number
}

const REWARD_RULES: Array<{ reward: Reward; earned: (i: RewardInputs) => boolean }> = [
  { reward: { id: 'first_light', name: 'First Light', kind: 'keepsake' }, earned: (i) => i.takenDayCount >= 1 },
  { reward: { id: 'steady_hand', name: 'Steady Hand', kind: 'theme' }, earned: (i) => i.bestResilientStreak >= 7 },
  { reward: { id: 'gentle_return', name: 'Gentle Return', kind: 'keepsake' }, earned: (i) => i.hasReturnAfterGap },
  {
    reward: { id: 'quiet_consistency', name: 'Quiet Consistency', kind: 'title' },
    earned: (i) => i.weeksWithThreePlus >= 4,
  },
  { reward: { id: 'inner_weather', name: 'Inner Weather', kind: 'keepsake' }, earned: (i) => i.checkInCount >= 5 },
  { reward: { id: 'honest_skies', name: 'Honest Skies', kind: 'keepsake' }, earned: (i) => i.distinctMoodLevels >= 3 },
  { reward: { id: 'tended_garden', name: 'Tended Garden', kind: 'theme' }, earned: (i) => i.activeDayCount >= 30 },
  { reward: { id: 'season_change', name: "Season's Turn", kind: 'theme' }, earned: (i) => i.distinctMonths >= 3 },
  // Check-in keepsakes. Deliberately no "N days without a miss" rule — that
  // is the grind pressure this surface avoids. Neglect casts the shadow in
  // the graphs; here, coming back after one is what gets honoured.
  { reward: { id: 'found_thread', name: 'Found Thread', kind: 'keepsake' }, earned: (i) => i.hasReturnAfterNeglect },
  { reward: { id: 'weathered', name: 'Weathered', kind: 'keepsake' }, earned: (i) => i.hardDayLogged },
  { reward: { id: 'steady_pulse', name: 'Steady Pulse', kind: 'title' }, earned: (i) => i.bestCheckInRhythm >= 7 },
  { reward: { id: 'kept_words', name: 'Kept Words', kind: 'keepsake' }, earned: (i) => i.noteCount >= 10 },
  { reward: { id: 'night_watch', name: 'Night Watch', kind: 'keepsake' }, earned: (i) => i.sleepLoggedCount >= 10 },
  { reward: { id: 'whole_picture', name: 'Whole Picture', kind: 'keepsake' }, earned: (i) => i.hasCompleteCheckIn },
  { reward: { id: 'toolkit', name: 'Toolkit', kind: 'keepsake' }, earned: (i) => i.strategyCount >= 3 },
  { reward: { id: 'long_light', name: 'Long Light', kind: 'theme' }, earned: (i) => i.checkInMonths >= 3 },
]

/** Rewards the user has earned (earned only — locked ones are never surfaced). */
export function earnedRewards(inputs: RewardInputs): Reward[] {
  return REWARD_RULES.filter((rule) => rule.earned(inputs)).map((rule) => rule.reward)
}

/** True if any gap of more than `minGap` calendar days exists between takes. */
export function hasReturnAfterGap(sortedDayKeys: string[], minGap = 2): boolean {
  for (let n = 1; n < sortedDayKeys.length; n += 1) {
    const previous = Date.parse(`${sortedDayKeys[n - 1]}T00:00:00Z`)
    const current = Date.parse(`${sortedDayKeys[n]}T00:00:00Z`)
    if ((current - previous) / 86_400_000 > minGap) return true
  }
  return false
}

/** Count of Monday-start weeks that contain at least `min` taken days. */
export function weeksWithThreePlus(dayKeys: Iterable<string>, min = 3): number {
  const perWeek = new Map<number, number>()
  for (const key of new Set(dayKeys)) {
    const ms = Date.parse(`${key}T00:00:00Z`)
    // 1970-01-01 is a Thursday; +3 days shifts the week boundary to Monday.
    const week = Math.floor((ms / 86_400_000 + 3) / 7)
    perWeek.set(week, (perWeek.get(week) ?? 0) + 1)
  }
  let count = 0
  for (const n of perWeek.values()) if (n >= min) count += 1
  return count
}

// ── Neglected check-ins ────────────────────────────────────────────────────
//
// A "neglect" day is one where the daily check-in reminder actually reached
// the user and no check-in was ever recorded for it. The record of what was
// sent lives in NotificationLog, which means neglect is non-retroactive by
// construction: days before reminders were switched on have no prompt rows,
// so they can never be marked. Only SUCCESS deliveries count — a failed send
// was never seen, so ignoring it isn't neglect.

/** Milliseconds since epoch for a "YYYY-MM-DD" key, at UTC midnight. */
function dayKeyToMs(key: string): number {
  return Date.parse(`${key}T00:00:00Z`)
}

/**
 * Days that were prompted but never answered.
 *
 * `today` is excluded: the reminder fires in the evening and the day runs
 * until midnight, so an unanswered prompt today is still pending, not
 * skipped. Result is sorted ascending.
 */
export function neglectedDays(promptedKeys: Iterable<string>, checkInKeys: Iterable<string>, today: string): string[] {
  const answered = new Set(checkInKeys)
  return [...new Set(promptedKeys)].filter((key) => key !== today && !answered.has(key)).sort()
}

/**
 * True when a check-in follows a neglected day — the "you came back" signal.
 * Both inputs are "YYYY-MM-DD", which sorts lexicographically as it does
 * chronologically, so the latest check-in beating the earliest miss is enough.
 */
export function hasReturnAfterNeglect(neglectedKeys: string[], checkInKeys: string[]): boolean {
  if (neglectedKeys.length === 0 || checkInKeys.length === 0) return false
  let earliestMiss = neglectedKeys[0]
  for (const key of neglectedKeys) if (key < earliestMiss) earliestMiss = key
  let latestCheckIn = checkInKeys[0]
  for (const key of checkInKeys) if (key > latestCheckIn) latestCheckIn = key
  return latestCheckIn > earliestMiss
}

/**
 * Most day keys falling inside any rolling `windowDays` span — "7 check-ins
 * in any 14 days" rewards rhythm without requiring an unbroken run.
 */
export function bestWindowCount(dayKeys: Iterable<string>, windowDays: number): number {
  const sorted = [...new Set(dayKeys)].sort().map(dayKeyToMs)
  const span = (windowDays - 1) * 86_400_000
  let best = 0
  let start = 0
  for (let end = 0; end < sorted.length; end += 1) {
    while (sorted[end] - sorted[start] > span) start += 1
    best = Math.max(best, end - start + 1)
  }
  return best
}
