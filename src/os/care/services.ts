import { create } from 'zustand'
import {
  advancePastEarlyDoses,
  canLogDoseEarly,
  earlyDoseHandled,
  nextReminderAt,
  reminderAnsweredFrom,
} from '@shared/care/engine'
import { latestPassedSlot, MAX_GOAL_AMOUNT } from '@shared/care/goals'
import {
  CARE_SETTINGS_KEY,
  DEFAULT_CRISIS_CONTACTS,
  defaultCareSettings,
  type Appointment,
  type CareSettings,
  type CheckIn,
  type DoseStatus,
  type Goal,
  type GoalEntry,
  type Medication,
  type MedicationLog,
  type MedicationState,
} from '@shared/care/models'
import { getZonedParts } from '@shared/care/timezone'
import { dayKey } from '@shared/care/stats'
import type { AppId } from '@shared/apps'
import type { AppNotificationChannel } from '@shared/notificationPreferences'
import { kvGet, kvSet } from '../kv'
import {
  checkInStore,
  crisisStore,
  goalEntryStore,
  goalStore,
  medicationStore,
  medLogStore,
  medStateStore,
} from './stores'

/**
 * Care operations shared by Medications, Appointments, Goals, Wellbeing and Spotlight.
 * Apps change user-owned records here; the reminder engine reacts on its next tick.
 */

// ---- Settings ----------------------------------------------------------------------

export const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

export const useCareSettings = create<{
  settings: CareSettings
  update: (patch: Partial<CareSettings>) => void
  load: () => void
}>((set, get) => ({
  settings: defaultCareSettings(browserTimezone()),
  update: (patch) => {
    set({ settings: { ...get().settings, ...patch } })
    kvSet(CARE_SETTINGS_KEY, get().settings)
  },
  load: () => {
    const saved = kvGet<Partial<CareSettings> | null>(CARE_SETTINGS_KEY, null)
    const settings = { ...defaultCareSettings(browserTimezone()), ...(saved ?? {}) }
    set({ settings })
    // The engine needs a timezone; save the browser's on first use so the server knows it.
    if (!saved) kvSet(CARE_SETTINGS_KEY, settings)
  },
}))

export const careTimezone = () => useCareSettings.getState().settings.timezone

export function updateAppNotification(appId: AppId, channel: AppNotificationChannel, enabled: boolean) {
  const { settings, update } = useCareSettings.getState()
  update({
    appNotifications: {
      ...settings.appNotifications,
      [appId]: { ...settings.appNotifications?.[appId], [channel]: enabled },
    },
  })
}

/** Today's YYYY-MM-DD in the care timezone (check-ins and goals are keyed by this). */
export const careToday = (now = Date.now()) => dayKey(getZonedParts(new Date(now), careTimezone()))

// ---- Medications ---------------------------------------------------------------------

const SCHEDULE_FIELDS: (keyof Medication)[] = [
  'scheduleKind',
  'times',
  'daysOfWeek',
  'daysOfMonth',
  'intervalMinutes',
  'cronExpression',
  'startDate',
  'endDate',
  'isActive',
]

export type MedicationInput = Omit<Medication, 'id' | 'created' | 'modified' | 'scheduleRev'>

export function createMedication(input: MedicationInput): Medication {
  return medicationStore.create({ ...input, scheduleRev: 1 })
}

/** Saves edits. Schedule changes bump scheduleRev so the engine recomputes the next reminder. */
export function updateMedication(id: string, patch: Partial<MedicationInput>): void {
  medicationStore.update(id, (med) => {
    const scheduleChanged = SCHEDULE_FIELDS.some(
      (key) => key in patch && JSON.stringify(patch[key as keyof MedicationInput]) !== JSON.stringify(med[key]),
    )
    return { ...patch, scheduleRev: scheduleChanged ? med.scheduleRev + 1 : med.scheduleRev }
  })
}

/**
 * The engine's state for a medication when it is current, otherwise a local preview computed
 * the same way (so a new or edited medication shows its next dose before the engine's next tick).
 */
export function effectiveState(med: Medication, now = Date.now()): MedicationState {
  const state = medStateStore.get(med.id)
  if (state && state.rev === med.scheduleRev) return state
  const scheduled = med.isActive && med.scheduleKind !== 'AS_NEEDED'
  const next = scheduled ? nextReminderAt(med, careTimezone(), now) : null
  return {
    id: med.id,
    rev: med.scheduleRev,
    nextReminderAt: next,
    lastReminderSentAt: state?.lastReminderSentAt ?? null,
    lastReminderSlot: state?.lastReminderSlot ?? null,
    followupSent: false,
    missedLogged: false,
    appliedSnoozeLogId: state?.appliedSnoozeLogId ?? null,
    lowSupplyNotifiedAtQuantity: state?.lowSupplyNotifiedAtQuantity ?? null,
    finished: scheduled && next === null,
  }
}

/** The pending snooze for a medication, if the engine hasn't applied it yet. */
function pendingSnooze(medId: string, state: MedicationState): MedicationLog | undefined {
  const latest = medLogStore
    .getState()
    .items.filter((l) => l.medicationId === medId && l.status === 'SNOOZED' && l.snoozeUntil)
    .sort((a, b) => b.created - a.created)[0]
  return latest?.id === state.appliedSnoozeLogId ? undefined : latest
}

/** Regular logs answer by time. Early logs answer their own slot. */
const loggedSince = (medId: string, since: number) =>
  medLogStore
    .getState()
    .items.some((l) => l.medicationId === medId && !l.loggedEarly && (l.created >= since || l.takenAt >= since))

/** An already batched dose can move outside the logging window after an edit. */
function waitingBatchedSlot(med: Medication, state: MedicationState, now: number): number | null {
  const { lastReminderSlot: slot, lastReminderSentAt: sentAt } = state
  if (
    !med.allowEarlySameDay ||
    slot == null ||
    sentAt === null ||
    slot <= now ||
    canLogDoseEarly(med, slot, now, careTimezone())
  )
    return null
  if (loggedSince(med.id, sentAt) || earlyDoseHandled(medLogStore.getState().items, med.id, slot)) return null
  return slot
}

/**
 * The next reminder after accounting for doses logged ahead of the engine's next tick.
 */
function upcomingReminder(med: Medication, state: MedicationState, now: number): number | null {
  const tz = careTimezone()
  const logs = medLogStore.getState().items
  const next = advancePastEarlyDoses(med, tz, logs, state.nextReminderAt)
  if (next !== null && next <= now && loggedSince(med.id, next)) {
    return advancePastEarlyDoses(med, tz, logs, nextReminderAt(med, tz, now))
  }
  return next
}

/** Next reminder time, taking a just-requested snooze into account. */
export function nextDose(med: Medication, now = Date.now()): number | null {
  const state = effectiveState(med, now)
  return (
    pendingSnooze(med.id, state)?.snoozeUntil ??
    waitingBatchedSlot(med, state, now) ??
    upcomingReminder(med, state, now)
  )
}

export type DoseStatusView = 'due' | 'upcoming' | 'later' | 'as-needed' | 'inactive' | 'finished'

/**
 * MedReminder's dashboard rule: a dose is due once its reminder fired and no log has
 * answered it since, or when its scheduled time has passed but the engine hasn't fired yet.
 */
export function doseStatus(med: Medication, now = Date.now()): DoseStatusView {
  if (!med.isActive) return 'inactive'
  if (med.scheduleKind === 'AS_NEEDED') return 'as-needed'
  const state = effectiveState(med, now)
  if (state.finished) return 'finished'
  const snooze = pendingSnooze(med.id, state)
  if (snooze) return snooze.snoozeUntil! <= now ? 'due' : snooze.snoozeUntil! <= now + 86_400_000 ? 'upcoming' : 'later'
  if (dueSince(med, now) !== null) return 'due'
  const next = waitingBatchedSlot(med, state, now) ?? upcomingReminder(med, state, now)
  return next !== null && (next <= now + 86_400_000 || earlyDoseAt(med, now) !== null) ? 'upcoming' : 'later'
}

/** When a due dose came due (its slot, or the end of a snooze), or null when nothing is due. */
export function dueSince(med: Medication, now = Date.now()): number | null {
  if (!med.isActive || med.scheduleKind === 'AS_NEEDED') return null
  const state = effectiveState(med, now)
  if (state.finished) return null
  const snooze = pendingSnooze(med.id, state)
  if (snooze) return snooze.snoozeUntil! <= now ? snooze.snoozeUntil! : null
  if (waitingBatchedSlot(med, state, now) !== null) return null
  const since = reminderAnsweredFrom(state, med, careTimezone())
  if (
    since !== null &&
    !loggedSince(med.id, since) &&
    !earlyDoseHandled(medLogStore.getState().items, med.id, state.lastReminderSlot ?? since)
  )
    return since
  const next = upcomingReminder(med, state, now)
  return next !== null && next <= now ? next : null
}

/** The upcoming occurrence available for early logging today. */
export function earlyDoseAt(med: Medication, now = Date.now()): number | null {
  if (!med.allowEarlySameDay || !med.isActive || med.scheduleKind === 'AS_NEEDED') return null
  const logs = medLogStore.getState()
  if (!logs.loaded || !medStateStore.getState().loaded) return null
  // Interval previews move with the clock until the worker has anchored the schedule.
  if (med.scheduleKind === 'INTERVAL' && medStateStore.get(med.id)?.rev !== med.scheduleRev) return null
  const state = effectiveState(med, now)
  if (state.finished || pendingSnooze(med.id, state)) return null
  const appliedSnooze = state.appliedSnoozeLogId ? medLogStore.get(state.appliedSnoozeLogId) : undefined
  if (appliedSnooze?.snoozeUntil === state.nextReminderAt) return null

  const timezone = careTimezone()
  const slot = advancePastEarlyDoses(med, timezone, logs.items, state.nextReminderAt)
  if (slot === null || !canLogDoseEarly(med, slot, now, timezone) || dueSince(med, now) !== null) return null
  return slot
}

/**
 * For an as-needed medication with a minimum gap between doses: when the next dose is allowed,
 * counted from the latest TAKEN log. Null when a dose can be taken now (or there is no limit).
 */
export function nextAllowedDose(med: Medication, now = Date.now()): number | null {
  if (med.scheduleKind !== 'AS_NEEDED' || !med.minIntervalMinutes) return null
  let last = -Infinity
  for (const l of medLogStore.getState().items)
    if (l.medicationId === med.id && l.status === 'TAKEN' && l.takenAt > last) last = l.takenAt
  const allowedAt = last + med.minIntervalMinutes * 60_000
  return allowedAt > now ? allowedAt : null
}

/** Logs a dose and consumes tracked supply. An early action is bound to the slot shown on its button. */
export function logDose(
  med: Medication,
  status: Extract<DoseStatus, 'TAKEN' | 'SKIPPED'>,
  options: { takenAt?: number; notes?: string; earlyFor?: number } = {},
): MedicationLog | null {
  const now = Date.now()
  const earlyFor = options.earlyFor
  const latest = medicationStore.get(med.id)
  if (earlyFor !== undefined && (status !== 'TAKEN' || !latest || earlyDoseAt(latest, now) !== earlyFor)) return null
  med = latest ?? med
  const takenAt = earlyFor === undefined ? (options.takenAt ?? now) : now
  if (status === 'TAKEN' && nextAllowedDose(med, takenAt) !== null) return null
  if (
    earlyFor === undefined &&
    med.allowEarlySameDay &&
    med.scheduleKind !== 'AS_NEEDED' &&
    dueSince(med, now) === null
  )
    return null
  const state = effectiveState(med, now)
  const entry = {
    medicationId: med.id,
    medicationName: med.name,
    status,
    takenAt,
    notes: options.notes ?? '',
    scheduledFor: earlyFor ?? state.lastReminderSentAt,
  }
  const log =
    earlyFor === undefined
      ? medLogStore.create(entry)
      : medLogStore.upsert({
          ...entry,
          id: `early-${med.id}-${earlyFor}`,
          created: now,
          modified: now,
          loggedEarly: true,
        })
  if (earlyFor !== undefined) void medLogStore.flush()
  if (status === 'TAKEN' && med.quantityRemaining !== null) {
    medicationStore.update(med.id, { quantityRemaining: Math.max(0, med.quantityRemaining - med.quantityPerDose) })
  }
  return log
}

/** Pushes the next reminder out by `minutes` and records it, as MedReminder's snooze did. */
export function snoozeDose(med: Medication, minutes: number): MedicationLog {
  const state = effectiveState(med)
  return medLogStore.create({
    medicationId: med.id,
    medicationName: med.name,
    status: 'SNOOZED',
    takenAt: Date.now(),
    notes: `Snoozed ${minutes} minutes`,
    scheduledFor: state.lastReminderSentAt,
    snoozeUntil: Date.now() + minutes * 60_000,
  })
}

/** A refill was picked up. A higher quantity also re-arms the low-supply alert. */
export function refillMedication(med: Medication, quantityAdded: number): void {
  medicationStore.update(med.id, { quantityRemaining: (med.quantityRemaining ?? 0) + quantityAdded })
}

/** Re-mark a log (e.g. a MISSED dose that was actually taken), keeping supply honest. */
export function remarkDose(logId: string, change: { status: DoseStatus; takenAt?: number; notes?: string }): void {
  const log = medLogStore.get(logId)
  if (!log) return
  const takenAt = change.takenAt ?? (change.status === 'TAKEN' && log.status !== 'TAKEN' ? Date.now() : log.takenAt)
  medLogStore.update(logId, { status: change.status, takenAt, notes: change.notes ?? log.notes })
  const med = medicationStore.get(log.medicationId)
  if (med && med.quantityRemaining !== null && change.status !== log.status) {
    const delta = change.status === 'TAKEN' ? -med.quantityPerDose : log.status === 'TAKEN' ? med.quantityPerDose : 0
    if (delta) medicationStore.update(med.id, { quantityRemaining: Math.max(0, med.quantityRemaining + delta) })
  }
}

/** Deletes one dose log (e.g. a duplicate), giving back the supply a TAKEN dose used. */
export function deleteDose(logId: string): void {
  const log = medLogStore.get(logId)
  if (!log) return
  medLogStore.remove(logId)
  const med = medicationStore.get(log.medicationId)
  if (med && med.quantityRemaining !== null && log.status === 'TAKEN')
    medicationStore.update(med.id, { quantityRemaining: med.quantityRemaining + med.quantityPerDose })
}

/** Deletes a medication and its history (MedReminder cascaded the delete). */
export function deleteMedication(id: string): void {
  medicationStore.remove(id)
  for (const log of medLogStore.getState().items.filter((l) => l.medicationId === id)) medLogStore.remove(log.id)
}

// ---- Appointments --------------------------------------------------------------------

export type AppointmentInput = Omit<Appointment, 'id' | 'created' | 'modified'>

export const normalizeOffsets = (offsets: number[]) =>
  [...new Set(offsets.filter((o) => Number.isFinite(o) && o >= 0))].sort((a, b) => b - a)

// ---- Goals ---------------------------------------------------------------------------

/** Latest passed reminder slot right now, stored when times change so new earlier times don't fire at once. */
export function reminderBaselineFor(times: string[]): string | null {
  return latestPassedSlot(times, getZonedParts(new Date(), careTimezone()))
}

export type GoalInput = Omit<Goal, 'id' | 'created' | 'modified' | 'targets' | 'reminderBaseline'> & { target: number }

export function createGoal(input: GoalInput): Goal {
  const { target, ...rest } = input
  return goalStore.create({
    ...rest,
    targets: [{ amount: target, effectiveDay: careToday() }],
    reminderBaseline: reminderBaselineFor(rest.reminderTimes),
  })
}

/** Edits a goal. A new target applies from today; past days keep the target they had. */
export function updateGoal(id: string, patch: Partial<Omit<GoalInput, 'kind'>>): void {
  goalStore.update(id, (goal) => {
    const { target, ...rest } = patch
    const day = careToday()
    const targets =
      target === undefined
        ? goal.targets
        : [...goal.targets.filter((t) => t.effectiveDay !== day), { amount: target, effectiveDay: day }]
    const timesChanged =
      rest.reminderTimes !== undefined && JSON.stringify(rest.reminderTimes) !== JSON.stringify(goal.reminderTimes)
    return { ...rest, targets, ...(timesChanged ? { reminderBaseline: reminderBaselineFor(rest.reminderTimes!) } : {}) }
  })
}

/** Logs progress in base units for today. Returns the entry so it can be undone. */
export function logGoalEntry(goal: Goal, amount: number): GoalEntry | null {
  if (!(amount > 0) || amount > MAX_GOAL_AMOUNT[goal.kind]) return null
  return goalEntryStore.create({ goalId: goal.id, amount, day: careToday(), loggedAt: Date.now() })
}

export function deleteGoal(id: string): void {
  goalStore.remove(id)
  for (const entry of goalEntryStore.getState().items.filter((e) => e.goalId === id)) goalEntryStore.remove(entry.id)
}

// ---- Wellbeing -----------------------------------------------------------------------

export type CheckInInput = Pick<CheckIn, 'mood' | 'energy' | 'anxiety' | 'note'> & { sleep?: number | null }

/** One check-in per local day: saving again today updates the same record. */
export function upsertTodayCheckIn(input: CheckInInput, sleepFromLog: number | null = null): CheckIn {
  const day = careToday()
  const existing = checkInStore.get(day)
  const now = Date.now()
  const sleep = input.sleep === undefined ? (existing ? existing.sleep : sleepFromLog) : input.sleep
  return checkInStore.upsert({ ...input, sleep, id: day, day, created: existing?.created ?? now, modified: now })
}

const CRISIS_SEEDED_KEY = 'care.crisisSeeded'

/** Copies the starter crisis lines once; deleting them all doesn't bring them back. */
export async function seedCrisisContacts(): Promise<void> {
  if (kvGet(CRISIS_SEEDED_KEY, false)) return
  kvSet(CRISIS_SEEDED_KEY, true, 0)
  await crisisStore.load()
  DEFAULT_CRISIS_CONTACTS.forEach((contact, index) => crisisStore.create({ ...contact, note: '', sortOrder: index }))
}

/** A medication's schedule in the shape shared/care/schedule and refill helpers expect. */
export const scheduleOf = (m: Medication) => ({
  kind: m.scheduleKind,
  times: m.times,
  daysOfWeek: m.daysOfWeek,
  daysOfMonth: m.daysOfMonth,
  intervalMinutes: m.intervalMinutes,
  cronExpression: m.cronExpression,
})
