// Delivery for the reminder engine on the FoxOS server: retry with backoff around each
// channel, every outcome recorded in the user's `notificationlog` collection.
// Channel code is ported from MedReminder (core/notify.ts and worker/deliver.ts).

import { ids } from '../idGenerator.ts'
import { appAllowed } from '../appAccess.ts'
import { isAppId } from '../../shared/apps.ts'
import type { CareDelivery, Outgoing } from '../../shared/care/engine.ts'
import type { DiscordMessage } from '../../shared/care/messages.ts'
import type { CareSettings, NotificationChannel, NotificationLog, NotificationType } from '../../shared/care/models.ts'
import * as db from '../db.ts'
import { assertPublicHttpsUrl } from './ssrf.ts'
import { appNotificationEnabled } from '../../shared/notificationPreferences.ts'

export const careEnv = {
  tickMs: Math.max(5_000, Number(process.env.CARE_TICK_MS ?? 30_000)),
  maxAttempts: Math.min(10, Math.max(1, Number(process.env.NOTIFY_MAX_ATTEMPTS ?? 3))),
  followupDelayMs: Math.max(60_000, Number(process.env.CARE_FOLLOWUP_DELAY_MS ?? 30 * 60_000)),
  missedDoseDelayMs: Math.max(60_000, Number(process.env.CARE_MISSED_DOSE_DELAY_MS ?? 2 * 60 * 60_000)),
  discordBotToken: process.env.DISCORD_BOT_TOKEN || null,
}

class NotificationError extends Error {}

// ---- Channels ----------------------------------------------------------------------

export async function sendDiscordWebhook(webhookUrl: string, message: DiscordMessage): Promise<void> {
  // The webhook URL is user-controlled: refuse internal destinations (SSRF).
  const url = await assertPublicHttpsUrl(webhookUrl)
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    let detail = body.slice(0, 200)
    try {
      detail = (JSON.parse(body) as { message?: string }).message ?? detail
    } catch {
      // not JSON; keep the raw text
    }
    const hint =
      response.status === 404 || response.status === 401
        ? ' The webhook may have been deleted or regenerated; paste a fresh webhook URL.'
        : ''
    throw new NotificationError(`Discord webhook failed (${response.status}): ${detail}.${hint}`)
  }
}

/** Direct message through the bot's REST API (no gateway connection needed). */
async function sendDiscordDm(botToken: string, discordUserId: string, message: DiscordMessage): Promise<void> {
  const api = 'https://discord.com/api/v10'
  const headers = { Authorization: `Bot ${botToken}`, 'Content-Type': 'application/json' }
  const channelResponse = await fetch(`${api}/users/@me/channels`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ recipient_id: discordUserId }),
  })
  if (!channelResponse.ok) throw new NotificationError(`Discord DM channel open failed (${channelResponse.status})`)
  const channel = (await channelResponse.json()) as { id: string }
  const messageResponse = await fetch(`${api}/channels/${channel.id}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify(message),
  })
  if (!messageResponse.ok) throw new NotificationError(`Discord DM send failed (${messageResponse.status})`)
}

// ---- Retry and logging -------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function withRetry(task: () => Promise<void>): Promise<{ ok: boolean; attempts: number; error: string | null }> {
  let lastError = ''
  for (let attempt = 1; attempt <= careEnv.maxAttempts; attempt++) {
    try {
      await task()
      return { ok: true, attempts: attempt, error: null }
    } catch (error) {
      lastError = (error as Error).message
      // 1s, 2s, 4s... capped at 15s so a tick can't stall for long.
      if (attempt < careEnv.maxAttempts) await sleep(Math.min(1000 * 2 ** (attempt - 1), 15_000))
    }
  }
  return { ok: false, attempts: careEnv.maxAttempts, error: lastError }
}

export async function logNotification(userId: string, entry: Omit<NotificationLog, 'id' | 'createdAt'>): Promise<void> {
  try {
    await db.putMany(userId, 'notificationlog', [{ id: await ids.generate(), createdAt: Date.now(), ...entry }])
  } catch (error) {
    console.error('Failed to write notification log', error)
  }
}

async function attempt(
  userId: string,
  channel: NotificationChannel,
  type: NotificationType,
  subject: string,
  task: () => Promise<void>,
) {
  const result = await withRetry(task)
  await logNotification(userId, {
    channel,
    type,
    subject,
    status: result.ok ? 'SUCCESS' : 'FAILED',
    attempts: result.attempts,
    error: result.error,
  })
  if (!result.ok) console.error(`[care] ${channel} delivery failed for ${userId}: ${result.error}`)
}

/** Delivers one engine notification over every channel the user enabled and configured. */
export function serverDelivery(userId: string): CareDelivery {
  return {
    async send(n: Outgoing, settings: CareSettings) {
      const user = await db.findUserById(userId)
      if (!user || user.disabled_at || (isAppId(n.foxos.appId) && !appAllowed(user, n.foxos.appId))) return
      if (settings.notifyFoxOS) {
        // The desktop picks these up as toasts; writing the row is the delivery.
        await logNotification(userId, {
          channel: 'FOXOS',
          type: n.type,
          subject: n.foxos.title,
          message: n.foxos.message,
          status: 'SUCCESS',
          attempts: 1,
          error: null,
        })
      }
      if (appNotificationEnabled(settings, n.foxos.appId, 'discord') && n.discord && settings.discordWebhookUrl) {
        await attempt(userId, 'DISCORD', n.type, n.subject, () =>
          sendDiscordWebhook(settings.discordWebhookUrl, n.discord!),
        )
      }
      if (
        appNotificationEnabled(settings, n.foxos.appId, 'discord') &&
        n.discordDm &&
        settings.discordUserId &&
        careEnv.discordBotToken
      ) {
        await attempt(userId, 'DISCORD_DM', n.type, n.subject, () =>
          sendDiscordDm(careEnv.discordBotToken!, settings.discordUserId, n.discordDm!),
        )
      }
    },
  }
}
