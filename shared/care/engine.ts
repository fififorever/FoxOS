// The reminder engine: MedReminder's worker jobs, ported to work over FoxOS collections.
// It runs on the FoxOS server for every account (MariaDB mode) or in the browser (local mode).
// Data access and delivery are injected, so the same code serves both.

import { formatGoalProgress, latestPassedSlot, remainingInContainers, targetForDay } from './goals.ts'
import {
  formatAppointmentReminderMessage,
  formatCheckInReminderMessage,
  formatDoseMarkedMissedMessage,
  formatGoalReminderMessage,
  formatMedicationReminderMessage,
  formatMissedDoseFollowupMessage,
  formatRefillReminderMessage,
  formatWeeklySummaryMessage,
  type DiscordMessage,
  type GoalReminderItem,
  type MedicationSummary,
} from './messages.ts'
import {
  CARE_SETTINGS_KEY,
  CARE_WORKER_KEY,
  defaultCareSettings,
  type Appointment,
  type AppointmentState,
  type CareSettings,
  type CheckIn,
  type Goal,
  type GoalEntry,
  type GoalState,
  type Medication,
  type MedicationLog,
  type MedicationState,
  type NotificationType,
} from './models.ts'
import { daysOfSupply, estimateDailyDoses } from './refill.ts'
import { describeSchedule, getNextOccurrence, type MedicationSchedule } from './schedule.ts'
import { addCalendarDays, formatInTimezone, getZonedParts, isValidReminderTime } from './timezone.ts'
import { dayKey, startOfWeek, summarizeWeek } from './stats.ts'
import { runRoutineReminders } from '../routines.ts'
import { runReminders } from '../reminders.ts'

export type CareCollection =
  | 'medications'
  | 'medlogs'
  | 'medstate'
  | 'appointments'
  | 'apptstate'
  | 'goals'
  | 'goalentries'
  | 'goalstate'
  | 'checkins'
  | 'routines'
  | 'reminders'
  | 'reminderstate'

export interface CareRepo {
  all<T>(collection: CareCollection): Promise<T[]>
  put(collection: CareCollection, records: object[]): Promise<void>
  kv<T>(key: string): Promise<T | null>
  setKv(key: string, value: unknown): Promise<void>
}

/** One notification, rendered for every channel. Delivery picks the channels the user enabled. */
export type Outgoing = {
  type: NotificationType
  subject: string
  /** Desktop notification inside FoxOS. */
  foxos: { title: string; message: string; appId: string }
  /** Discord webhook message. */
  discord?: DiscordMessage
  /** Discord direct message via the bot (missed-dose follow-ups). */
  discordDm?: DiscordMessage
}

export interface CareDelivery {
  send(notification: Outgoing, settings: CareSettings): Promise<void>
}

export type EngineConfig = {
  /** Dose not logged this long after the reminder: follow-up nudge. */
  followupDelayMs: number
  /** Still not logged this long after the reminder: auto-log as MISSED. */
  missedDoseDelayMs: number
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = { followupDelayMs: 30 * 60_000, missedDoseDelayMs: 2 * 60 * 60_000 }

export function medicationSchedule(med: Medication, timezone: string): MedicationSchedule {
  return {
    kind: med.scheduleKind,
    times: med.times,
    daysOfWeek: med.daysOfWeek,
    daysOfMonth: med.daysOfMonth,
    intervalMinutes: med.intervalMinutes,
    cronExpression: med.cronExpression,
    timezone,
    startDate: med.startDate === null ? null : new Date(med.startDate),
    endDate: med.endDate === null ? null : new Date(med.endDate),
  }
}

export function nextReminderAt(med: Medication, timezone: string, after: number): number | null {
  return getNextOccurrence(medicationSchedule(med, timezone), new Date(after))?.getTime() ?? null
}

export function canLogDoseEarly(med: Medication, slot: number, now: number, timezone: string): boolean {
  if (!med.allowEarlySameDay || slot <= now) return false
  const minutes = med.earlyWindowMinutes
  if (minutes != null && (!Number.isSafeInteger(minutes) || slot - now > minutes * 60_000)) return false
  return dayKey(getZonedParts(new Date(slot), timezone)) === dayKey(getZonedParts(new Date(now), timezone))
}

/** True when a regular TAKEN or SKIPPED log answers the reminder sent at `since`. */
export function doseHandled(logs: MedicationLog[], medicationId: string, since: number): boolean {
  return logs.some(
    (l) =>
      l.medicationId === medicationId &&
      !l.loggedEarly &&
      (l.status === 'TAKEN' || l.status === 'SKIPPED') &&
      (l.takenAt >= since || l.created >= since),
  )
}

export function earlyDoseHandled(logs: MedicationLog[], medicationId: string, slot: number): boolean {
  return logs.some(
    (l) =>
      l.medicationId === medicationId &&
      l.loggedEarly &&
      l.scheduledFor === slot &&
      (l.status === 'TAKEN' || l.status === 'SKIPPED'),
  )
}

/** Step over answered occurrences while keeping the original schedule as the anchor. */
export function advancePastEarlyDoses(
  med: Medication,
  timezone: string,
  logs: MedicationLog[],
  next: number | null,
  through = Infinity,
): number | null {
  while (next !== null && next <= through && earlyDoseHandled(logs, med.id, next)) {
    const following = nextReminderAt(med, timezone, next)
    if (following !== null && following <= next) return null
    next = following
  }
  return next
}

/**
 * Earliest log time that answers the last reminder: its scheduled slot or when it was sent,
 * whichever came first. A dose logged after the slot but before the engine fired still counts.
 *
 * The slot must belong to the latest send. A worker that doesn't record slots (an older build)
 * leaves the previous one behind: for twice-daily meds the 20:00 reminder would keep the 10:00
 * slot, and the morning's dose would wrongly answer it. A slot with a later occurrence at or
 * before the send is therefore moved forward to that occurrence.
 */
export function reminderAnsweredFrom(
  state: Pick<MedicationState, 'lastReminderSentAt' | 'lastReminderSlot'>,
  med: Medication,
  timezone: string,
): number | null {
  const sent = state.lastReminderSentAt
  if (sent === null) return null
  let slot = state.lastReminderSlot ?? sent
  for (let i = 0; i < 100; i++) {
    const following = nextReminderAt(med, timezone, slot)
    if (following === null || following > sent) break
    slot = following
  }
  return Math.min(sent, slot)
}

/** Fresh state for a medication whose schedule (or active flag) changed. */
function rearm(med: Medication, previous: MedicationState | undefined, timezone: string, now: number): MedicationState {
  const scheduled = med.isActive && med.scheduleKind !== 'AS_NEEDED'
  const next = scheduled ? nextReminderAt(med, timezone, now) : null
  return {
    id: med.id,
    rev: med.scheduleRev,
    nextReminderAt: next,
    lastReminderSentAt: previous?.lastReminderSentAt ?? null,
    lastReminderSlot: previous?.lastReminderSlot ?? null,
    // Editing resets the cycle flags, as MedReminder's PATCH /medications did.
    followupSent: false,
    missedLogged: false,
    appliedSnoozeLogId: previous?.appliedSnoozeLogId ?? null,
    lowSupplyNotifiedAtQuantity: previous?.lowSupplyNotifiedAtQuantity ?? null,
    finished: scheduled && next === null,
  }
}

/** Runs every job once for one account. */
export async function runCareTick(
  repo: CareRepo,
  delivery: CareDelivery,
  userName: string,
  now = Date.now(),
  config = DEFAULT_ENGINE_CONFIG,
): Promise<void> {
  const settings = { ...defaultCareSettings(), ...((await repo.kv<CareSettings>(CARE_SETTINGS_KEY)) ?? {}) }
  const tz = settings.timezone
  const send = (n: Outgoing) => delivery.send(n, settings)

  // Logs are only loaded when a job needs them.
  let logsCache: MedicationLog[] | null = null
  const logs = async () => (logsCache ??= await repo.all<MedicationLog>('medlogs'))

  // ---- medication reminders ---------------------------------------------------------
  const meds = await repo.all<Medication>('medications')
  const states = new Map((await repo.all<MedicationState>('medstate')).map((s) => [s.id, s]))
  const changed = new Map<string, MedicationState>()
  const save = (s: MedicationState) => {
    states.set(s.id, s)
    changed.set(s.id, s)
  }

  for (const med of meds) {
    const state = states.get(med.id)
    if (!state || state.rev !== med.scheduleRev) save(rearm(med, state, tz, now))
  }
  const activeScheduled = meds.filter((m) => m.isActive && m.scheduleKind !== 'AS_NEEDED')

  // Apply snoozes: the newest SNOOZED log for the current cycle moves the reminder once.
  if (meds.length) {
    const snoozes = (await logs()).filter((l) => l.status === 'SNOOZED' && l.snoozeUntil)
    for (const med of meds) {
      const state = states.get(med.id)!
      const latest = snoozes.filter((l) => l.medicationId === med.id).sort((a, b) => b.created - a.created)[0]
      if (!latest || latest.id === state.appliedSnoozeLogId || !med.isActive || med.scheduleKind === 'AS_NEEDED')
        continue
      save({
        ...state,
        nextReminderAt: latest.snoozeUntil!,
        followupSent: true,
        missedLogged: true,
        appliedSnoozeLogId: latest.id,
      })
    }
  }

  // Keep a future occurrence pending so deleting an early log can restore its reminder.
  for (const med of activeScheduled) {
    const state = states.get(med.id)!
    const next = advancePastEarlyDoses(med, tz, await logs(), state.nextReminderAt, now)
    if (next !== state.nextReminderAt) save({ ...state, nextReminderAt: next, finished: next === null })
  }

  if (changed.size) {
    await repo.put('medstate', [...changed.values()])
    changed.clear()
  }

  const anyDue = activeScheduled.some((m) => {
    const s = states.get(m.id)!
    return s.nextReminderAt !== null && s.nextReminderAt <= now
  })
  if (anyDue) {
    const cutoff = settings.batchWindowMinutes > 0 ? now + settings.batchWindowMinutes * 60_000 : now
    const due = activeScheduled
      .filter((m) => {
        const s = states.get(m.id)!
        return s.nextReminderAt !== null && s.nextReminderAt <= cutoff
      })
      .sort((a, b) => states.get(a.id)!.nextReminderAt! - states.get(b.id)!.nextReminderAt!)
    const summaries: MedicationSummary[] = []
    for (const med of due) {
      const state = states.get(med.id)!
      const firedAt = state.nextReminderAt ?? now
      if (firedAt > now) {
        if (earlyDoseHandled(await logs(), med.id, firedAt)) continue
        if (med.allowEarlySameDay && !canLogDoseEarly(med, firedAt, now, tz)) continue
      }
      // Advance from the scheduled time so delayed ticks don't drift, but never into the past.
      let next = nextReminderAt(med, tz, firedAt) ?? nextReminderAt(med, tz, now)
      if (next !== null && next <= now) next = nextReminderAt(med, tz, now)
      // Already logged since the slot passed (before this tick got to it): advance quietly.
      const alreadyLogged = firedAt <= now && doseHandled(await logs(), med.id, firedAt)
      save({
        ...state,
        lastReminderSentAt: now,
        lastReminderSlot: firedAt,
        followupSent: alreadyLogged,
        missedLogged: alreadyLogged,
        nextReminderAt: next,
        finished: next === null,
      })
      if (alreadyLogged) continue
      summaries.push({
        id: med.id,
        name: med.name,
        dosage: med.dosage,
        instructions: med.instructions,
        scheduleText: describeSchedule({
          kind: med.scheduleKind,
          times: med.times,
          daysOfWeek: med.daysOfWeek,
          daysOfMonth: med.daysOfMonth,
          intervalMinutes: med.intervalMinutes,
          cronExpression: med.cronExpression,
        }),
        nextReminderAt: next === null ? null : new Date(next),
      })
    }
    // State is saved before delivery: a failed send is logged, never re-fired every tick.
    await repo.put('medstate', [...changed.values()])
    changed.clear()
    if (summaries.length) {
      const list = summaries.map((m) => `${m.name}${m.dosage ? ` (${m.dosage})` : ''}`).join(', ')
      await send({
        type: 'MEDICATION_REMINDER',
        subject:
          summaries.length === 1
            ? `Medication reminder: ${summaries[0].name}`
            : `Medication reminder: ${summaries.length} medications`,
        foxos: { title: 'Time for your medication', message: list, appId: 'medications' },
        discord: formatMedicationReminderMessage(summaries, settings.discordUserId || null),
      })
    }
  }

  // ---- missed-dose follow-ups and auto-missed logs ------------------------------------
  const followups = activeScheduled.filter((m) => {
    const s = states.get(m.id)!
    const slot = s.lastReminderSlot
    if (m.allowEarlySameDay && slot != null && slot > now && !canLogDoseEarly(m, slot, now, tz)) return false
    return (
      s.lastReminderSentAt !== null &&
      ((!s.followupSent && s.lastReminderSentAt <= now - config.followupDelayMs) ||
        (!s.missedLogged && s.lastReminderSentAt <= now - config.missedDoseDelayMs))
    )
  })
  for (const med of followups) {
    const state = states.get(med.id)!
    const remindedAt = state.lastReminderSentAt!
    const entries = await logs()
    const handled =
      earlyDoseHandled(entries, med.id, state.lastReminderSlot ?? remindedAt) ||
      doseHandled(entries, med.id, reminderAnsweredFrom(state, med, tz)!)
    let next = state
    if (!state.followupSent && remindedAt <= now - config.followupDelayMs) {
      next = { ...next, followupSent: true }
      save(next)
      await repo.put('medstate', [next])
      if (!handled) {
        await send({
          type: 'MISSED_DOSE_FOLLOWUP',
          subject: `Missed dose follow-up: ${med.name}`,
          foxos: {
            title: `Don't forget: ${med.name}`,
            message: "Your reminder went out a while ago and this dose hasn't been logged yet.",
            appId: 'medications',
          },
          discordDm: formatMissedDoseFollowupMessage(med, new Date(remindedAt)),
        })
      }
    }
    if (!state.missedLogged && remindedAt <= now - config.missedDoseDelayMs) {
      next = { ...next, missedLogged: true }
      save(next)
      if (!handled) {
        // Deterministic id: if the state write below failed, a retry can't log the dose twice.
        const log: MedicationLog = {
          id: `missed-${med.id}-${remindedAt}`,
          created: now,
          modified: now,
          medicationId: med.id,
          medicationName: med.name,
          status: 'MISSED',
          scheduledFor: remindedAt,
          takenAt: remindedAt,
          notes: 'Automatically marked as missed',
        }
        await repo.put('medlogs', [log])
        ;(logsCache as MedicationLog[] | null)?.push(log)
      }
      await repo.put('medstate', [next])
      if (!handled) {
        await send({
          type: 'MISSED_DOSE_LOGGED',
          subject: `Dose logged as missed: ${med.name}`,
          foxos: {
            title: `Dose logged as missed: ${med.name}`,
            message: 'If you did take it, re-mark it as taken in Medications > History.',
            appId: 'medications',
          },
          discordDm: formatDoseMarkedMissedMessage(med, new Date(remindedAt)),
        })
      }
    }
  }
  changed.clear()

  // ---- refill reminders ------------------------------------------------------------
  for (const med of meds) {
    if (!med.isActive || med.quantityRemaining === null) continue
    let state = states.get(med.id)!
    // A refill (quantity above the level we alerted at) re-arms the alert.
    if (state.lowSupplyNotifiedAtQuantity !== null) {
      if (med.quantityRemaining <= state.lowSupplyNotifiedAtQuantity) continue
      state = { ...state, lowSupplyNotifiedAtQuantity: null }
      save(state)
    }
    const remaining = med.quantityRemaining
    const daysLeft = daysOfSupply(
      remaining,
      med.quantityPerDose,
      estimateDailyDoses({
        kind: med.scheduleKind,
        times: med.times,
        daysOfWeek: med.daysOfWeek,
        daysOfMonth: med.daysOfMonth,
        intervalMinutes: med.intervalMinutes,
      }),
    )
    // Unknown cadence (CRON / AS_NEEDED): treat the threshold as doses left instead of days.
    const low =
      daysLeft !== null
        ? daysLeft <= med.refillThresholdDays
        : remaining <= med.refillThresholdDays * med.quantityPerDose
    if (!low) continue
    save({ ...state, lowSupplyNotifiedAtQuantity: remaining })
    await send({
      type: 'REFILL_DUE',
      subject: `Refill soon: ${med.name}`,
      foxos: {
        title: `Refill soon: ${med.name}`,
        message:
          daysLeft !== null
            ? `About ${daysLeft} day${daysLeft === 1 ? '' : 's'} of supply left.`
            : `${remaining} remaining.`,
        appId: 'medications',
      },
      discord: formatRefillReminderMessage(med, remaining, daysLeft),
    })
  }
  if (changed.size) await repo.put('medstate', [...changed.values()])

  // ---- appointment reminders -------------------------------------------------------
  const appointments = (await repo.all<Appointment>('appointments')).filter((a) => !a.cancelled)
  if (appointments.length) {
    const apptStates = new Map((await repo.all<AppointmentState>('apptstate')).map((s) => [s.id, s]))
    for (const appt of appointments) {
      const state = apptStates.get(appt.id) ?? { id: appt.id, sent: [] }
      for (const offset of [...new Set(appt.reminderOffsets)]) {
        const key = `${offset}@${appt.startsAt}`
        if (state.sent.includes(key) || appt.startsAt - offset * 60_000 > now) continue
        // Mark sent first so a crash mid-delivery can't double-notify.
        state.sent = [...state.sent.filter((k) => k.endsWith(`@${appt.startsAt}`)), key]
        await repo.put('apptstate', [state])
        // Don't spam long-past appointments (e.g. after downtime).
        if (appt.startsAt < now - 24 * 60 * 60_000) continue
        const summary = {
          id: appt.id,
          title: appt.title,
          startsAt: new Date(appt.startsAt),
          location: appt.location,
          notes: appt.notes,
          timezone: tz,
        }
        await send({
          type: 'APPOINTMENT_REMINDER',
          subject: `Appointment: ${appt.title}`,
          foxos: {
            title: appt.title,
            message: `${formatInTimezone(summary.startsAt, tz)}${appt.location ? `, ${appt.location}` : ''}`,
            appId: 'appointments',
          },
          discord: formatAppointmentReminderMessage(summary, offset, settings.discordUserId || null),
        })
      }
    }
  }

  // ---- weekly summary and check-in reminder ----------------------------------------
  const parts = getZonedParts(new Date(now), tz)
  const today = dayKey(parts)
  const worker = (await repo.kv<{ weeklySummarySentAt: number | null; checkInReminderSentAt: number | null }>(
    CARE_WORKER_KEY,
  )) ?? { weeklySummarySentAt: null, checkInReminderSentAt: null }

  if (settings.weeklySummary && parts.weekday === 0 && parts.hour >= 18) {
    const weekStart = startOfWeek(new Date(now), tz).getTime()
    if (worker.weeklySummarySentAt === null || worker.weeklySummarySentAt < weekStart) {
      // Mark sent first so a tick cut off mid-delivery (e.g. a restart) can't double-notify.
      worker.weeklySummarySentAt = now
      await repo.setKv(CARE_WORKER_KEY, worker)
      const all = await logs()
      const week = summarizeWeek(
        all.filter((l) => l.takenAt >= weekStart).map((l) => ({ status: l.status, takenAt: new Date(l.takenAt) })),
        tz,
      )
      const takenDays = new Set(
        all.filter((l) => l.status === 'TAKEN').map((l) => dayKey(getZonedParts(new Date(l.takenAt), tz))),
      )
      let streakDays = 0
      let cursor = parts
      if (!takenDays.has(dayKey(cursor))) cursor = addCalendarDays(cursor, -1)
      while (takenDays.has(dayKey(cursor))) {
        streakDays++
        cursor = addCalendarDays(cursor, -1)
      }
      const stats = { ...week, streakDays }
      await send({
        type: 'WEEKLY_SUMMARY',
        subject: 'Weekly summary',
        foxos: {
          title: 'Your week in review',
          message: `${stats.taken} taken, ${stats.skipped} skipped, ${stats.missed} missed.`,
          appId: 'medications',
        },
        discord: formatWeeklySummaryMessage(userName, stats),
      })
    }
  }

  if (settings.notifyCheckIn && isValidReminderTime(settings.checkInReminderTime)) {
    const [hour, minute] = settings.checkInReminderTime.split(':').map(Number)
    const passed = parts.hour > hour || (parts.hour === hour && parts.minute >= minute)
    const sentToday =
      worker.checkInReminderSentAt !== null &&
      dayKey(getZonedParts(new Date(worker.checkInReminderSentAt), tz)) === today
    if (passed && !sentToday) {
      // Mark sent first so a tick cut off mid-delivery (e.g. a restart) can't double-notify.
      worker.checkInReminderSentAt = now
      await repo.setKv(CARE_WORKER_KEY, worker)
      const checkIns = await repo.all<CheckIn>('checkins')
      if (!checkIns.some((c) => c.day === today)) {
        await send({
          type: 'CHECK_IN_REMINDER',
          subject: 'Daily check-in',
          foxos: {
            title: 'How are you feeling today?',
            message: 'Take a moment to check in with yourself.',
            appId: 'wellbeing',
          },
          discord: formatCheckInReminderMessage(userName),
        })
      }
    }
  }

  // ---- goal reminders --------------------------------------------------------------
  const goals = (await repo.all<Goal>('goals')).filter((g) => g.isActive && g.reminderTimes.length > 0)
  if (goals.length) {
    const goalStates = new Map((await repo.all<GoalState>('goalstate')).map((s) => [s.id, s]))
    const handled: GoalState[] = []
    const items: GoalReminderItem[] = []
    let entries: GoalEntry[] | null = null
    for (const goal of goals) {
      const slot = latestPassedSlot(goal.reminderTimes, parts)
      const last = goalStates.get(goal.id)?.lastReminderSlot ?? null
      const baseline =
        [last, goal.reminderBaseline]
          .filter((s): s is string => !!s)
          .sort()
          .pop() ?? null
      // Fixed-width keys, so string order is chronological order.
      if (!slot || (baseline !== null && baseline >= slot)) continue
      handled.push({ id: goal.id, lastReminderSlot: slot })
      const target = targetForDay(goal.targets, today)
      if (target === null) continue
      entries ??= await repo.all<GoalEntry>('goalentries')
      const progress = entries
        .filter((e) => e.goalId === goal.id && e.day === today)
        .reduce((sum, e) => sum + e.amount, 0)
      if (progress >= target) continue
      items.push({
        name: goal.name,
        progress: formatGoalProgress(progress, target, goal),
        hint: goal.kind === 'VOLUME' ? remainingInContainers(target - progress, goal.presets) : null,
      })
    }
    if (handled.length) {
      // Slots advance even for met goals or failed delivery, as in MedReminder.
      await repo.put('goalstate', handled)
      if (items.length) {
        await send({
          type: 'GOAL_REMINDER',
          subject: `Daily goals (${items.length})`,
          foxos: {
            title: "Today's goals: still to do",
            message: items.map((i) => `${i.name} ${i.progress}${i.hint ? ` (${i.hint})` : ''}`).join(', '),
            appId: 'goals',
          },
          discord: formatGoalReminderMessage(userName, items),
        })
      }
    }
  }
  await runRoutineReminders(repo, delivery, settings, now)
  await runReminders(repo, delivery, settings, now)
}
