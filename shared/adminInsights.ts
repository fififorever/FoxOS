import { APP_CATALOG, type AppId } from './apps.ts'
import type { AuditEntry } from './admin.ts'
import type { CollectionName } from './storage.ts'

export const DAY_MS = 86_400_000
export const HOUR_MS = 3_600_000
export const INSIGHT_PERIODS = [7, 30, 90] as const
export type InsightPeriod = (typeof INSIGHT_PERIODS)[number]
export type ActivityEvent = { appId: AppId; opens: number; activeMs: number }
export type ActivityBucket = ActivityEvent & { userId: string; hour: number; firstAt: number; lastAt: number }
export type ActivityTotals = { opens: number; activeMs: number; activeDays: number; appsUsed: number }
export type AppInsight = ActivityEvent & { activeDays: number; lastAt: number }
export type ActivityInsight = {
  totals: ActivityTotals
  previous: ActivityTotals
  firstAt: number | null
  lastAt: number | null
  daily: { day: string; opens: number; activeMs: number }[]
  hours: number[]
  apps: AppInsight[]
  longestStreak: number
  currentStreak: number
}
export type StorageSlice = { collection: CollectionName; records: number; bytes: number; updatedAt: number | null }
export type UserSession = {
  id: string
  createdAt: number
  expiresAt: number
  lastSeenAt: number | null
  device: string
  current: boolean
}
export type UserInsights = {
  generatedAt: number
  days: InsightPeriod
  activity: ActivityInsight
  storage: StorageSlice[]
  sessions: UserSession[]
  audit: AuditEntry[]
  adminNote: string
}
export type ManagementInsights = {
  generatedAt: number
  days: InsightPeriod
  activity: ActivityInsight
  users: {
    userId: string
    opens: number
    activeMs: number
    activeDays: number
    appsUsed: number
    lastAt: number | null
  }[]
  dailyActive: { day: string; users: number }[]
  appAdoption: { appId: AppId; users: number }[]
}

export const dayKey = (at: number) => new Date(at).toISOString().slice(0, 10)
export const periodStart = (now: number, days: number) => Math.floor(now / DAY_MS) * DAY_MS - (days - 1) * DAY_MS

/** UTC calendar days, including today; the preceding window has the same number of days. */
export function activityInsight(rows: ActivityBucket[], days: InsightPeriod, now: number): ActivityInsight {
  const start = periodStart(now, days)
  const current = rows.filter((r) => r.hour >= start && r.hour <= now)
  const previous = rows.filter((r) => r.hour >= start - days * DAY_MS && r.hour < start)
  const totals = (buckets: ActivityBucket[]): ActivityTotals => ({
    opens: buckets.reduce((n, r) => n + r.opens, 0),
    activeMs: buckets.reduce((n, r) => n + r.activeMs, 0),
    activeDays: new Set(buckets.map((r) => dayKey(r.hour))).size,
    appsUsed: new Set(buckets.map((r) => r.appId)).size,
  })
  const daily = Array.from({ length: days }, (_, i) => ({ day: dayKey(start + i * DAY_MS), opens: 0, activeMs: 0 }))
  const byDay = new Map(daily.map((d) => [d.day, d]))
  const hours = Array<number>(24).fill(0)
  const apps = new Map<AppId, AppInsight & { dates: Set<string> }>()
  const activeDays = new Set<string>()
  for (const row of current) {
    const date = dayKey(row.hour)
    const day = byDay.get(date)!
    day.opens += row.opens
    day.activeMs += row.activeMs
    hours[new Date(row.hour).getUTCHours()] += row.activeMs
    activeDays.add(date)
    const app = apps.get(row.appId) ?? {
      appId: row.appId,
      opens: 0,
      activeMs: 0,
      activeDays: 0,
      lastAt: 0,
      dates: new Set<string>(),
    }
    app.opens += row.opens
    app.activeMs += row.activeMs
    app.lastAt = Math.max(app.lastAt, row.lastAt)
    app.dates.add(date)
    apps.set(row.appId, app)
  }
  let longestStreak = 0,
    streak = 0
  for (const day of daily) {
    streak = activeDays.has(day.day) ? streak + 1 : 0
    longestStreak = Math.max(longestStreak, streak)
  }
  // An unfinished today does not break a streak that ran through yesterday.
  let cursor = Math.floor(now / DAY_MS) * DAY_MS
  if (!activeDays.has(dayKey(cursor))) cursor -= DAY_MS
  let currentStreak = 0
  while (cursor >= start && activeDays.has(dayKey(cursor))) {
    currentStreak++
    cursor -= DAY_MS
  }
  return {
    totals: totals(current),
    previous: totals(previous),
    firstAt: rows.length ? rows.reduce((at, r) => Math.min(at, r.firstAt), Infinity) : null,
    lastAt: current.length ? current.reduce((at, r) => Math.max(at, r.lastAt), 0) : null,
    daily,
    hours,
    longestStreak,
    currentStreak,
    apps: [...apps.values()]
      .map(({ dates, ...app }) => ({ ...app, activeDays: dates.size }))
      .sort(
        (a, b) =>
          b.activeMs - a.activeMs ||
          b.opens - a.opens ||
          APP_CATALOG[a.appId].name.localeCompare(APP_CATALOG[b.appId].name),
      ),
  }
}

/** Metadata only. Never inspect note titles, health details, file paths, or record contents. */
export const STORAGE_LABELS: Record<StorageSlice['collection'], string> = {
  fs: 'Files',
  notes: 'Notes',
  kv: 'Preferences & desktop',
  journal: 'Journal',
  memories: 'Memories',
  ideas: 'Ideas',
  projects: 'Projects',
  routines: 'Routines',
  reminders: 'Reminders',
  reminderlists: 'Reminder lists',
  reminderstate: 'Reminder state',
  capsules: 'Time capsules',
  snippets: 'Code snippets',
  codemuseum: 'Code museum',
  devnotes: 'Developer journal',
  devactivity: 'Development logs',
  museum: 'Museum',
  medications: 'Medications',
  medlogs: 'Medication logs',
  medstate: 'Medication state',
  appointments: 'Appointments',
  apptstate: 'Appointment state',
  goals: 'Goals',
  goalentries: 'Goal entries',
  goalstate: 'Goal state',
  checkins: 'Wellbeing check-ins',
  sleeplogs: 'Sleep logs',
  coping: 'Coping tools',
  crisis: 'Support plan',
  notificationlog: 'Notification history',
  widgets: 'Widgets',
  workouts: 'Workouts',
  workoutlogs: 'Workout logs',
  animetracked: 'Tracked anime',
}
