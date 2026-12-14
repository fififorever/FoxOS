/**
 * Care data (ported from MedReminder). Each type is one FoxOS storage collection.
 *
 * Ownership rule, so the server worker and the browser never overwrite each other's writes:
 * - User-owned collections (medications, appointments, goals, ...) are written only by the apps.
 * - Worker-owned collections (`*state`, `notificationlog`) are written only by the reminder engine.
 *   The engine also *inserts* MISSED dose logs, but never edits a log afterwards.
 * Instead of writing worker state directly, apps leave signals the engine reacts to
 * (`scheduleRev`, SNOOZED logs carrying `snoozeUntil`, `reminderBaseline`).
 */

import type { GoalKind, GoalPreset, VolumeUnit } from './goals.ts'
import type { ScheduleKind } from './schedule.ts'

type Base = { id: string; created: number; modified: number }

// ---- Medications -------------------------------------------------------------------

export type Medication = Base & {
  name: string
  dosage: string
  instructions: string
  scheduleKind: ScheduleKind
  /** HH:mm (DAILY / WEEKLY / MONTHLY) */
  times: string[]
  /** 0=Sun..6=Sat (WEEKLY) */
  daysOfWeek: number[]
  /** 1..31 (MONTHLY); days past a month's end clamp to its last day */
  daysOfMonth: number[]
  intervalMinutes: number | null
  cronExpression: string | null
  /** Epoch ms bounds, inclusive. */
  startDate: number | null
  endDate: number | null
  isActive: boolean
  /** Allow logging a scheduled dose before its time on the same day in the care timezone. */
  allowEarlySameDay?: boolean
  /** Maximum minutes early when enabled. Null or absent allows the full scheduled day. */
  earlyWindowMinutes?: number | null
  /** null = supply tracking off. */
  quantityRemaining: number | null
  quantityPerDose: number
  refillThresholdDays: number
  /** AS_NEEDED only: minimum minutes between TAKEN doses (null/absent = no limit). */
  minIntervalMinutes?: number | null
  /** Bumped whenever schedule fields or isActive change; the engine recomputes the next reminder. */
  scheduleRev: number
}

export const DOSE_STATUSES = ['TAKEN', 'SKIPPED', 'SNOOZED', 'MISSED'] as const
export type DoseStatus = (typeof DOSE_STATUSES)[number]

export type MedicationLog = Base & {
  medicationId: string
  /** Denormalised so history still reads well after a medication is deleted. */
  medicationName: string
  status: DoseStatus
  /** The reminder occurrence this log answers, when known. */
  scheduledFor: number | null
  /** This log answers the exact occurrence in scheduledFor. */
  loggedEarly?: boolean
  takenAt: number
  notes: string
  /** SNOOZED only: when the reminder should fire again. */
  snoozeUntil?: number | null
}

/** Worker-owned reminder bookkeeping for one medication (id = medication id). */
export type MedicationState = {
  id: string
  /** scheduleRev this state was computed for. */
  rev: number
  nextReminderAt: number | null
  lastReminderSentAt: number | null
  /** Scheduled time of the dose the last reminder was for (absent on older records). */
  lastReminderSlot?: number | null
  followupSent: boolean
  missedLogged: boolean
  /** Latest SNOOZED log already applied, so a snooze moves the reminder once. */
  appliedSnoozeLogId: string | null
  /** Supply level when the low-supply alert fired; a higher quantity (refill) re-arms it. */
  lowSupplyNotifiedAtQuantity: number | null
  /** Schedule has no future occurrence (past its end date). */
  finished: boolean
}

// ---- Appointments ------------------------------------------------------------------

export type Appointment = Base & {
  title: string
  startsAt: number
  location: string
  notes: string
  cancelled: boolean
  /** Minutes before start to remind (e.g. 1440, 60, 0). */
  reminderOffsets: number[]
}

/** Worker-owned (id = appointment id). Keys are `${offset}@${startsAt}`, so rescheduling re-arms. */
export type AppointmentState = { id: string; sent: string[] }

// ---- Daily goals ---------------------------------------------------------------------

export type GoalTarget = { amount: number; effectiveDay: string }

export type Goal = Base & {
  name: string
  category: string
  kind: GoalKind
  unitLabel: string
  volumeUnit: VolumeUnit | null
  presets: GoalPreset[]
  reminderTimes: string[]
  /**
   * Latest passed reminder slot when reminder times were last edited, so newly added
   * earlier times don't fire immediately (MedReminder's lastReminderSlot reset).
   */
  reminderBaseline: string | null
  isActive: boolean
  sortOrder: number
  /** Append-only target history; same-day edits overwrite that day's entry. */
  targets: GoalTarget[]
}

export type GoalEntry = Base & { goalId: string; amount: number; day: string; loggedAt: number }

/** Worker-owned (id = goal id). */
export type GoalState = { id: string; lastReminderSlot: string | null }

// ---- Wellbeing -----------------------------------------------------------------------

/** One per local day; the record id is the day ("YYYY-MM-DD"), which makes it an upsert. */
export type CheckIn = Base & {
  day: string
  mood: number
  sleep: number | null
  energy: number | null
  anxiety: number | null
  note: string
}

export type CopingStrategy = Base & { title: string; body: string; sortOrder: number }
export type CrisisContact = Base & { name: string; phone: string; note: string; sortOrder: number }

// ---- Notifications -------------------------------------------------------------------

export type NotificationChannel = 'FOXOS' | 'DISCORD' | 'DISCORD_DM'
export type NotificationType =
  | 'MEDICATION_REMINDER'
  | 'MISSED_DOSE_FOLLOWUP'
  | 'MISSED_DOSE_LOGGED'
  | 'APPOINTMENT_REMINDER'
  | 'REFILL_DUE'
  | 'WEEKLY_SUMMARY'
  | 'CHECK_IN_REMINDER'
  | 'GOAL_REMINDER'
  /** A new episode of a tracked anime aired (sent by the Anime worker, not the care engine). */
  | 'ANIME_EPISODE'
  | 'ROUTINE_REMINDER'
  | 'REMINDER'
  | 'TEST'

/** Delivery history. FOXOS-channel rows double as the desktop's notification inbox. */
export type NotificationLog = {
  id: string
  createdAt: number
  channel: NotificationChannel
  type: NotificationType
  status: 'SUCCESS' | 'FAILED'
  subject: string
  /** FOXOS channel: body text shown in the desktop notification. */
  message?: string
  error: string | null
  attempts: number
}

// ---- Settings (kv) -------------------------------------------------------------------

/** User-editable (kv key `care.settings`). */
export type CareSettings = {
  timezone: string
  /** Desktop notifications from the reminder engine. */
  notifyFoxOS: boolean
  notifyDiscord: boolean
  discordWebhookUrl: string
  /** Mentioned in webhook reminders; receives missed-dose follow-ups by DM (needs a bot token). */
  discordUserId: string
  /** Independent channel preferences for every installed app. Missing entries preserve existing behavior. */
  appNotifications?: import('../notificationPreferences.ts').AppNotificationPreferences
  /** 0 disables batching; otherwise reminders due within this window are grouped. */
  batchWindowMinutes: number
  weeklySummary: boolean
  notifyCheckIn: boolean
  checkInReminderTime: string
}

/** Worker-owned (kv key `care.worker`). */
export type CareWorkerState = {
  id: 'care.worker'
  value: { weeklySummarySentAt: number | null; checkInReminderSentAt: number | null }
}

export const CARE_SETTINGS_KEY = 'care.settings'
export const CARE_WORKER_KEY = 'care.worker'

export function defaultCareSettings(timezone = 'UTC'): CareSettings {
  return {
    timezone,
    notifyFoxOS: true,
    notifyDiscord: false,
    discordWebhookUrl: '',
    discordUserId: '',
    appNotifications: {},
    batchWindowMinutes: 0,
    weeklySummary: false,
    notifyCheckIn: false,
    checkInReminderTime: '19:00',
  }
}

/** Starter crisis lines from MedReminder, copied once and then fully editable. */
export const DEFAULT_CRISIS_CONTACTS = [
  { name: 'Stanislaus County Behavioral Health & Recovery Services', phone: '1-888-376-6246' },
  { name: '988 Suicide & Crisis Lifeline', phone: '988' },
  { name: 'Michelle · BHRS Adult Assessment Team', phone: '1-209-552-2743' },
]
