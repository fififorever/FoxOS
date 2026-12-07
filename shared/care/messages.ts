// Notification message formatting, ported from MedReminder's core/notify.ts (brand renamed to FoxOS).
// Delivery (webhooks and the FoxOS desktop) lives elsewhere; this file is pure.

import { streakTier, type StreakTierId } from './stats.ts'

// --- Discord shapes -----------------------------------------------------------------

export interface DiscordEmbedField {
  name: string
  value: string
  inline: boolean
}

export interface DiscordEmbed {
  title: string
  description: string
  color: number
  fields: DiscordEmbedField[]
  timestamp: string
  /** Makes the title a link. */
  url?: string
  thumbnail?: { url: string }
}

export interface DiscordMessage {
  content: string
  embeds: DiscordEmbed[]
  allowed_mentions?: { users: string[]; parse?: ('users' | 'roles' | 'everyone')[] }
}

// --- message formatting -----------------------------------------------------------

export interface MedicationSummary {
  id: string
  name: string
  dosage: string
  scheduleText: string
  instructions?: string
  nextReminderAt?: Date | null
}

function discordRelative(date: Date): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:R>`
}

function discordShort(date: Date): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:f>`
}

export function formatMedicationReminderMessage(
  medications: MedicationSummary[],
  mentionUserId?: string | null,
): DiscordMessage {
  const mention = mentionUserId ? ` | <@!${mentionUserId}>` : ''
  const embeds = medications.slice(0, 10).map((med) => ({
    title: `💊 ${med.name}`,
    description: 'Time to take your medication',
    color: 0xf472b6,
    fields: [
      { name: 'Dosage', value: med.dosage || 'N/A', inline: true },
      { name: 'Schedule', value: med.scheduleText || 'N/A', inline: true },
      {
        name: 'Next Reminder',
        value: med.nextReminderAt ? discordRelative(med.nextReminderAt) : 'N/A',
        inline: true,
      },
      ...(med.instructions ? [{ name: 'Instructions', value: med.instructions, inline: false }] : []),
    ],
    timestamp: new Date().toISOString(),
  }))

  return {
    content: `🔔 Medication Reminder${mention}`,
    embeds,
    allowed_mentions: { users: mentionUserId ? [mentionUserId] : [] },
  }
}

export function formatMissedDoseFollowupMessage(
  medication: { name: string; dosage: string; instructions?: string },
  remindedAt: Date,
): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: `⏰ Don't forget: ${medication.name}`,
        description: `Your reminder went out ${discordRelative(remindedAt)} and this dose hasn't been logged yet. Please take it when you can 💊`,
        color: 0xf472b6,
        fields: [
          { name: 'Dosage', value: medication.dosage || 'N/A', inline: true },
          ...(medication.instructions ? [{ name: 'Instructions', value: medication.instructions, inline: false }] : []),
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export function formatDoseMarkedMissedMessage(
  medication: { name: string; dosage: string },
  scheduledFor: Date,
): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: `📋 Dose logged as missed: ${medication.name}`,
        description: `The dose scheduled ${discordRelative(scheduledFor)} was never logged, so it's been recorded as missed. If you did take it, you can re-mark it as taken from Medications > History.`,
        color: 0xf472b6,
        fields: [{ name: 'Dosage', value: medication.dosage || 'N/A', inline: true }],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export interface AppointmentSummary {
  id: string
  title: string
  startsAt: Date
  location?: string
  notes?: string
  timezone: string
}

export function formatAppointmentReminderMessage(
  appointment: AppointmentSummary,
  offsetMinutes: number,
  mentionUserId?: string | null,
): DiscordMessage {
  const mention = mentionUserId ? ` | <@!${mentionUserId}>` : ''
  const whenLabel =
    offsetMinutes === 0
      ? 'starting now'
      : offsetMinutes % 1440 === 0
        ? `in ${offsetMinutes / 1440} day(s)`
        : offsetMinutes % 60 === 0
          ? `in ${offsetMinutes / 60} hour(s)`
          : `in ${offsetMinutes} minute(s)`

  return {
    content: `📅 Appointment Reminder${mention}`,
    embeds: [
      {
        title: `📅 ${appointment.title}`,
        description: `Your appointment is ${whenLabel}`,
        color: 0x10b981,
        fields: [
          {
            name: 'When',
            value: `${discordShort(appointment.startsAt)} (${discordRelative(appointment.startsAt)})`,
            inline: false,
          },
          ...(appointment.location ? [{ name: 'Location', value: appointment.location, inline: true }] : []),
          ...(appointment.notes ? [{ name: 'Notes', value: appointment.notes, inline: false }] : []),
        ],
        timestamp: new Date().toISOString(),
      },
    ],
    allowed_mentions: { users: mentionUserId ? [mentionUserId] : [] },
  }
}

export function formatRefillReminderMessage(
  medication: { name: string; dosage: string },
  quantityRemaining: number,
  daysLeft: number | null,
): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: `🧴 Refill soon: ${medication.name}`,
        description:
          daysLeft !== null
            ? `You have about **${daysLeft} day${daysLeft === 1 ? '' : 's'}** of supply left: time to arrange a refill.`
            : 'Your supply is running low: time to arrange a refill.',
        color: 0xf472b6,
        fields: [
          { name: 'Dosage', value: medication.dosage || 'N/A', inline: true },
          { name: 'Remaining', value: `${quantityRemaining}`, inline: true },
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export interface WeeklySummaryStats {
  taken: number
  skipped: number
  missed: number
  bestDay: string | null
  streakDays: number
}

// Discord has no presentation layer, so the evolving-streak emoji lives
// here; the web app keeps its own richer map in StreakCard.tsx.
const STREAK_TIER_EMOJI: Record<StreakTierId, string> = {
  spark: '✨',
  seedling: '🌱',
  ember: '🔥',
  flame: '🔥',
  bonfire: '🎇',
  blaze: '☄️',
  inferno: '🌋',
  phoenix: '🐦‍🔥',
}

function streakEmoji(days: number): string {
  const tier = streakTier(days)
  return tier ? STREAK_TIER_EMOJI[tier.id] : '🔥'
}

export function formatWeeklySummaryMessage(name: string, stats: WeeklySummaryStats): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: '📊 Your week in review',
        description: `Hi ${name}! Here's how your week went.`,
        color: 0xf472b6,
        fields: [
          { name: 'Taken', value: `${stats.taken}`, inline: true },
          { name: 'Skipped', value: `${stats.skipped}`, inline: true },
          { name: 'Missed', value: `${stats.missed}`, inline: true },
          ...(stats.bestDay ? [{ name: 'Best day', value: stats.bestDay, inline: true }] : []),
          ...(stats.streakDays > 0
            ? [
                {
                  name: 'Current streak',
                  value: `${streakEmoji(stats.streakDays)} ${stats.streakDays} day${stats.streakDays === 1 ? '' : 's'}`,
                  inline: true,
                },
              ]
            : []),
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export function formatCheckInReminderMessage(name: string): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: '💙 How are you feeling today?',
        description: `Hi ${name}! Take a moment to check in with yourself: log your mood in the Wellbeing app.`,
        color: 0xf472b6,
        fields: [],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export interface GoalReminderItem {
  name: string
  /** e.g. "3.8 / 10 cups" */
  progress: string
  /** optional nudge, e.g. "about 2.3 Jugs to go" */
  hint: string | null
}

export function formatGoalReminderMessage(name: string, goals: GoalReminderItem[]): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: '🎯 Daily goals: still to do',
        description: `Hi ${name}! A few of today's goals aren't done yet. Log progress in the Goals app.`,
        color: 0x6366f1,
        fields: goals.map((goal) => ({
          name: goal.name,
          value: goal.hint ? `${goal.progress} (${goal.hint})` : goal.progress,
          inline: false,
        })),
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export function formatTestMessage(name: string): DiscordMessage {
  return {
    content: '',
    embeds: [
      {
        title: '✅ Test notification',
        description: `Hi ${name}! Your FoxOS Discord notifications are working.`,
        color: 0x10b981,
        fields: [],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}
