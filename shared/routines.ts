import type { CareDelivery, CareRepo } from './care/engine.ts'
import type { CareSettings } from './care/models.ts'
import type { DiscordMessage } from './care/messages.ts'
import { dayKey } from './care/stats.ts'
import { getZonedParts, isValidReminderTime } from './care/timezone.ts'

export type ScheduledRoutine = {
  id: string
  name: string
  steps: { id: string; text: string; enabled: boolean }[]
  completedOn: string | null
  completedSteps: string[]
  schedule?: { time: string; days: number[]; reminder: boolean; paused: boolean }
}

export function formatRoutineReminder(routine: ScheduledRoutine, settings: CareSettings, now: number): DiscordMessage {
  const userId = settings.discordUserId.trim()
  const recipient = /^\d{17,20}$/.test(userId) ? userId : null
  const day = dayKey(getZonedParts(new Date(now), settings.timezone))
  const completed = routine.completedOn === day ? routine.completedSteps : []
  const enabled = routine.steps.filter((s) => s.enabled)
  const remaining = enabled.filter((s) => !completed.includes(s.id))
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const days = [...new Set(routine.schedule?.days ?? [])].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort()
  const checklist = remaining
    .slice(0, 5)
    .map((s) => `• ${s.text.replace(/\s+/g, ' ').trim().slice(0, 170) || 'Untitled step'}`)
  if (remaining.length > 5) checklist.push(`…plus ${remaining.length - 5} more steps in FoxOS`)
  return {
    content: recipient ? `<@${recipient}>` : '',
    allowed_mentions: { parse: [], users: recipient ? [recipient] : [] },
    embeds: [
      {
        title: `Time for ${routine.name || 'your routine'}`.slice(0, 256),
        description: 'A little care, every day. Your next small step is ready.',
        color: 0x3fa37a,
        fields: [
          {
            name: 'Scheduled for',
            value: `${routine.schedule?.time || 'Anytime'} · ${settings.timezone}`.slice(0, 128),
            inline: true,
          },
          {
            name: 'Repeats',
            value: days.length === 7 ? 'Every day' : days.map((d) => weekdays[d]).join(', ') || 'Unscheduled',
            inline: true,
          },
          { name: 'Your checklist', value: checklist.join('\n') || 'All steps complete.', inline: false },
          {
            name: 'Today’s progress',
            value: `${enabled.length - remaining.length} of ${enabled.length} steps complete · Check off your steps in FoxOS → Routines.`,
            inline: false,
          },
        ],
        timestamp: new Date(now).toISOString(),
      },
    ],
  }
}

export function routineDue(routine: ScheduledRoutine, timezone: string, now: number): string | null {
  const schedule = routine.schedule
  if (!schedule || schedule.paused || !schedule.reminder || !isValidReminderTime(schedule.time)) return null
  const parts = getZonedParts(new Date(now), timezone)
  if (!schedule.days.includes(parts.weekday)) return null
  const time = `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
  if (time < schedule.time) return null
  const day = dayKey(parts)
  const enabled = routine.steps.filter((s) => s.enabled)
  if (!enabled.length || (routine.completedOn === day && enabled.every((s) => routine.completedSteps.includes(s.id))))
    return null
  return day
}

/** One nudge per routine/day, with today's overdue routines caught up after downtime. */
export async function runRoutineReminders(repo: CareRepo, delivery: CareDelivery, settings: CareSettings, now: number) {
  const routines = await repo.all<ScheduledRoutine>('routines')
  const day = dayKey(getZonedParts(new Date(now), settings.timezone))
  const state = await repo.kv<{ day: string; sent: string[] }>('routines.reminders')
  const sent = new Set(state?.day === day ? state.sent : [])
  for (const routine of routines) {
    if (sent.has(routine.id) || !routineDue(routine, settings.timezone, now)) continue
    // Persist before delivery, matching the care engine's duplicate prevention policy.
    sent.add(routine.id)
    await repo.setKv('routines.reminders', { day, sent: [...sent] })
    const message = `Time for ${routine.name.toLowerCase()}`
    await delivery.send(
      {
        type: 'ROUTINE_REMINDER',
        subject: routine.name,
        foxos: { title: routine.name, message, appId: 'routines' },
        discord: formatRoutineReminder(routine, settings, now),
      },
      settings,
    )
  }
}
