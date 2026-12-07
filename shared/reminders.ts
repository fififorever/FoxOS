import type { CareDelivery, CareRepo } from './care/engine.ts'
import type { CareSettings } from './care/models.ts'
import { dayKey } from './care/stats.ts'
import { getZonedParts, isValidReminderTime, zonedTimeToUtc } from './care/timezone.ts'

export type ReminderRepeat = {
  frequency: 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'
  interval: number
  /** Preserves the original day across shorter months and leap years. */
  anchorDate: string
}

export type Reminder = {
  id: string
  created: number
  modified: number
  title: string
  notes: string
  listId: string
  dueDate: string | null
  /** A date-only reminder notifies at 09:00 in the reminder timezone. */
  dueTime: string | null
  flagged: boolean
  completedAt: number | null
  repeat?: ReminderRepeat | null
  seriesId?: string
  /** Prevents completing a restored occurrence from spawning a duplicate. */
  nextOccurrenceId?: string | null
}
export type ReminderList = { id: string; created: number; modified: number; name: string; color: string }
export type ReminderState = { id: string; slot: string }
export type ReminderView = 'today' | 'scheduled' | 'all' | 'flagged' | 'completed'

export function validReminderDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function reminderSlot(reminder: Reminder): string | null {
  if (!reminder.dueDate || !validReminderDate(reminder.dueDate)) return null
  const time = reminder.dueTime || '09:00'
  return isValidReminderTime(time) ? `${reminder.dueDate}T${time}` : null
}

export function reminderDueAt(reminder: Reminder, timezone: string): number | null {
  const slot = reminderSlot(reminder)
  if (!slot) return null
  const [year, month, day] = reminder.dueDate!.split('-').map(Number)
  const [hour, minute] = slot.slice(11).split(':').map(Number)
  return zonedTimeToUtc(year, month, day, hour, minute, timezone).getTime()
}

export function reminderRepeatLabel(repeat: ReminderRepeat | null | undefined): string {
  if (!repeat) return ''
  if (repeat.frequency === 'weekdays') return 'Every weekday'
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[repeat.frequency]
  return repeat.interval === 1 ? `Every ${unit}` : `Every ${repeat.interval} ${unit}s`
}

/** Finds the next scheduled occurrence after both this due date and the completion instant. */
export function nextReminderDate(reminder: Reminder, timezone: string, now: number): string | null {
  const repeat = reminder.repeat
  if (
    !repeat ||
    !reminderSlot(reminder) ||
    !validReminderDate(repeat.anchorDate) ||
    !Number.isInteger(repeat.interval) ||
    repeat.interval < 1 ||
    repeat.interval > 365
  )
    return null
  const start = new Date(`${reminder.dueDate}T12:00:00Z`)
  const today = dayKey(getZonedParts(new Date(now), timezone))
  const reference = new Date(`${today}T12:00:00Z`)
  const anchorDay = Number(repeat.anchorDate.slice(8, 10))
  const dayDifference = Math.floor((reference.getTime() - start.getTime()) / 86_400_000)
  let candidate: Date
  if (repeat.frequency === 'daily' || repeat.frequency === 'weekly') {
    const step = repeat.interval * (repeat.frequency === 'weekly' ? 7 : 1)
    const periods = Math.max(1, Math.floor(dayDifference / step))
    candidate = new Date(start)
    candidate.setUTCDate(start.getUTCDate() + periods * step)
    const date = candidate.toISOString().slice(0, 10)
    if ((reminderDueAt({ ...reminder, dueDate: date }, timezone) ?? -Infinity) <= now)
      candidate.setUTCDate(candidate.getUTCDate() + step)
  } else if (repeat.frequency === 'weekdays') {
    candidate = new Date(start)
    candidate.setUTCDate(start.getUTCDate() + Math.max(1, dayDifference))
    for (let i = 0; i < 8; i++) {
      const date = candidate.toISOString().slice(0, 10)
      if (
        candidate.getUTCDay() !== 0 &&
        candidate.getUTCDay() !== 6 &&
        (reminderDueAt({ ...reminder, dueDate: date }, timezone) ?? -Infinity) > now
      )
        break
      candidate.setUTCDate(candidate.getUTCDate() + 1)
    }
  } else if (repeat.frequency === 'monthly' || repeat.frequency === 'yearly') {
    const step = repeat.interval * (repeat.frequency === 'yearly' ? 12 : 1)
    const months =
      (reference.getUTCFullYear() - start.getUTCFullYear()) * 12 + reference.getUTCMonth() - start.getUTCMonth()
    const periods = Math.max(1, Math.floor(months / step))
    const atMonth = (offset: number) => {
      const date = new Date(start)
      date.setUTCDate(1)
      date.setUTCMonth(start.getUTCMonth() + offset)
      const last = new Date(date)
      last.setUTCMonth(last.getUTCMonth() + 1, 0)
      date.setUTCDate(Math.min(anchorDay, last.getUTCDate()))
      return date
    }
    candidate = atMonth(periods * step)
    if ((reminderDueAt({ ...reminder, dueDate: candidate.toISOString().slice(0, 10) }, timezone) ?? -Infinity) <= now)
      candidate = atMonth((periods + 1) * step)
  } else return null
  const date = candidate.toISOString().slice(0, 10)
  return validReminderDate(date) ? date : null
}

/** Completed occurrences remain in history; deterministic successor ids prevent duplicate series. */
export function reminderCompletion(
  reminder: Reminder,
  timezone: string,
  now: number,
): { current: Reminder; next: Reminder | null } {
  if (reminder.completedAt !== null) return { current: { ...reminder, completedAt: null, modified: now }, next: null }
  const date = reminder.nextOccurrenceId ? null : nextReminderDate(reminder, timezone, now)
  const seriesId = reminder.seriesId || reminder.id
  const nextId = date ? `${seriesId}:${date}` : null
  return {
    current: {
      ...reminder,
      completedAt: now,
      modified: now,
      ...(nextId ? { seriesId, nextOccurrenceId: nextId } : {}),
    },
    next: nextId
      ? {
          ...reminder,
          id: nextId,
          seriesId,
          nextOccurrenceId: null,
          dueDate: date,
          completedAt: null,
          created: now,
          modified: now,
        }
      : null,
  }
}

export function reminderInView(reminder: Reminder, view: ReminderView, today: string): boolean {
  if (view === 'completed') return reminder.completedAt !== null
  if (reminder.completedAt !== null) return false
  if (view === 'today') return !!reminder.dueDate && reminder.dueDate <= today
  if (view === 'scheduled') return !!reminder.dueDate
  if (view === 'flagged') return reminder.flagged
  return true
}

/** State is stored separately so the worker never overwrites the user's edits. */
export async function runReminders(repo: CareRepo, delivery: CareDelivery, settings: CareSettings, now: number) {
  const reminders = await repo.all<Reminder>('reminders')
  const due = reminders.filter(
    (r) => r.completedAt === null && !!r.title.trim() && (reminderDueAt(r, settings.timezone) ?? Infinity) <= now,
  )
  if (!due.length) return
  const states = new Map((await repo.all<ReminderState>('reminderstate')).map((s) => [s.id, s.slot]))
  const today = dayKey(getZonedParts(new Date(now), settings.timezone))
  for (const reminder of due) {
    const slot = reminderSlot(reminder)!
    if (states.get(reminder.id) === slot) continue
    await repo.put('reminderstate', [{ id: reminder.id, slot }])
    const userId = /^\d{17,20}$/.test(settings.discordUserId.trim()) ? settings.discordUserId.trim() : null
    const when = `${reminder.dueDate} · ${reminder.dueTime || '09:00'} · ${settings.timezone}`
    await delivery.send(
      {
        type: 'REMINDER',
        subject: reminder.title,
        foxos: { title: reminder.title, message: reminder.notes.slice(0, 240) || when, appId: 'reminders' },
        discord: {
          content: userId ? `<@${userId}>` : '',
          allowed_mentions: { parse: [], users: userId ? [userId] : [] },
          embeds: [
            {
              title: reminder.title.slice(0, 256),
              description: reminder.notes.slice(0, 2000) || 'A little nudge for something you wanted to remember.',
              color: reminder.flagged ? 0xf59e0b : 0x4a7bd6,
              fields: [
                { name: 'Due', value: when, inline: true },
                { name: 'Status', value: reminder.dueDate! < today ? 'Overdue' : 'Ready to do', inline: true },
                ...(reminder.repeat
                  ? [{ name: 'Repeats', value: reminderRepeatLabel(reminder.repeat), inline: true }]
                  : []),
              ],
              timestamp: new Date(now).toISOString(),
            },
          ],
        },
      },
      settings,
    )
  }
}
