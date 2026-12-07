import { setTimeout as delay } from 'node:timers/promises'
import { assertPublicHttpsUrl, isObviouslyInternalHost } from './care/ssrf.ts'
import { getServerSetting } from './db.ts'
import { runTick } from './workers.ts'

export const SERVER_NOTIFICATION_WEBHOOK = 'serverNotificationsWebhookUrl'

type AccountEvent = 'user.signed_up' | 'user.created_by_admin'

const labels: Record<AccountEvent, string> = {
  'user.signed_up': 'User signed up',
  'user.created_by_admin': 'Administrator created an account',
}

export class ServerNotificationError extends Error {}

export function parseServerNotificationWebhook(value: unknown): string | null | undefined {
  if (value === null) return null
  if (typeof value !== 'string' || value.length > 2048) return
  try {
    const url = new URL(value.trim())
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !isObviouslyInternalHost(url.hostname)
    ) {
      return url.href
    }
  } catch {
    return
  }
}

async function configuredWebhook(): Promise<URL | null> {
  const url = await getServerSetting(SERVER_NOTIFICATION_WEBHOOK)
  if (!url) return null
  return assertPublicHttpsUrl(url).catch(() => {
    throw new ServerNotificationError('The webhook must resolve to a public HTTPS endpoint.')
  })
}

async function postNotification(webhook: URL, message: string, event: object) {
  const discord = /^(?:(?:canary|ptb)\.)?discord(?:app)?\.com$/.test(webhook.hostname)
  const body = JSON.stringify(discord ? { content: message, allowed_mentions: { parse: [] } } : { ...event, message })
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(4_000),
    }).catch(() => {
      throw new ServerNotificationError('FoxOS could not reach the webhook.')
    })
    await response.body?.cancel().catch(() => undefined)
    if (response.ok) return
    const retryMs = Math.max(250, Number(response.headers.get('retry-after') ?? 1) * 1000)
    if (response.status !== 429 || attempt !== 0 || !(retryMs <= 3_000)) {
      throw new ServerNotificationError(`The webhook returned HTTP ${response.status}.`)
    }
    await delay(retryMs)
  }
}

export async function testServerNotification(): Promise<boolean> {
  const webhook = await configuredWebhook()
  if (!webhook) return false
  await postNotification(webhook, 'FoxOS server notification test', {
    event: 'server.test',
    occurredAt: new Date().toISOString(),
  })
  return true
}

export function notifyServer({ id, username }: { id: string; username: string }, event: AccountEvent) {
  const occurredAt = new Date().toISOString()
  runTick('server notifications', async () => {
    const webhook = await configuredWebhook()
    if (!webhook) return
    try {
      await postNotification(webhook, `${labels[event]} · ${username}`, { event, occurredAt, user: { id, username } })
    } catch (error) {
      console.error(
        '[server notifications]',
        event,
        error instanceof ServerNotificationError ? error.message : 'Delivery failed',
      )
    }
  })
}
