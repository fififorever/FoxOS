import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { APP_IDS } from '../shared/apps.ts'
import { defaultCareSettings } from '../shared/care/models.ts'
import { appNotificationEnabled, appNotificationPreference } from '../shared/notificationPreferences.ts'
import type { Outgoing } from '../shared/care/engine.ts'

process.env.DATABASE_URL = 'mysql://test:test@127.0.0.1/foxos_test'
process.env.DISCORD_BOT_TOKEN = 'test-only'
const db = await import('../server/db.ts')
const { ids } = await import('../server/idGenerator.ts')
const { serverDelivery } = await import('../server/care/delivery.ts')

test('existing settings retain delivery and old app choices until explicitly changed', () => {
  const settings = { ...defaultCareSettings(), notifyDiscord: true }
  delete settings.appNotifications
  assert.equal(appNotificationEnabled(settings, 'medications', 'discord'), true)
  assert.equal(appNotificationPreference(settings, 'anime', 'discord', false), false)
  assert.equal(appNotificationEnabled(settings, 'unknown-app', 'discord'), false)
  settings.appNotifications = { anime: { discord: true }, routines: { discord: false } }
  assert.equal(appNotificationPreference(settings, 'anime', 'discord', false), true)
  assert.equal(appNotificationEnabled(settings, 'routines', 'discord'), false)
})

test('real delivery honors Discord preferences for every app and never bypasses master controls', async () => {
  const originalQuery = db.pool.query
  const originalFetch = globalThis.fetch
  const originalGenerate = ids.generate
  const calls: string[] = []
  const logs: string[] = []
  let disabled = false
  db.pool.query = (async (sql: string, args: unknown[]) => {
    if (sql.startsWith('SELECT * FROM foxos_users'))
      return [[{ id: 'user', role: 'superuser', disabled_at: disabled ? 1 : null, app_access: null }], []]
    if (sql.startsWith('INSERT INTO foxos_notificationlog')) {
      const records = args[0] as [string, string, string, number][]
      logs.push(...records.map((r) => (JSON.parse(r[2]) as { channel: string }).channel))
      return [[], []]
    }
    throw new Error(`Unexpected SQL: ${sql}`)
  }) as typeof db.pool.query
  ids.generate = async () => '00000000-0000-4000-8000-000000000000'
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    return url.endsWith('/users/@me/channels')
      ? new Response(JSON.stringify({ id: 'dm-test' }), { status: 200 })
      : new Response(null, { status: 204 })
  }) as typeof fetch
  const settings = {
    ...defaultCareSettings(),
    notifyFoxOS: false,
    notifyDiscord: true,
    discordWebhookUrl: 'https://1.1.1.1/webhook-test',
    discordUserId: '683530527239962627',
  }
  const notice: Outgoing = {
    type: 'ROUTINE_REMINDER',
    subject: 'Test',
    foxos: { title: 'Test', message: 'Test', appId: 'routines' },
    discord: { content: 'Test', embeds: [] },
  }
  try {
    for (const appId of APP_IDS) {
      for (const discord of [false, true]) {
        calls.length = 0
        logs.length = 0
        await serverDelivery('user').send(
          { ...notice, foxos: { ...notice.foxos, appId } },
          { ...settings, appNotifications: { [appId]: { discord } } },
        )
        assert.equal(calls.filter((c) => c.includes('1.1.1.1')).length, Number(discord), `${appId}: Discord`)
        assert.deepEqual(logs.sort(), discord ? ['DISCORD'] : [])
      }
    }
    calls.length = 0
    const allOn = { routines: { discord: true } }
    await serverDelivery('user').send(notice, { ...settings, notifyDiscord: false, appNotifications: allOn })
    assert.equal(calls.length, 0)
    await serverDelivery('user').send(
      { ...notice, discordDm: notice.discord },
      { ...settings, appNotifications: { routines: { discord: false } } },
    )
    assert.equal(calls.length, 0, 'Discord Off also suppresses DMs')
    await serverDelivery('user').send(
      { ...notice, discordDm: notice.discord },
      { ...settings, appNotifications: { routines: { discord: true } } },
    )
    assert.equal(calls.length, 3, 'Discord On permits webhook and DM channel creation/delivery')
    calls.length = 0
    disabled = true
    await serverDelivery('user').send(notice, { ...settings, appNotifications: allOn })
    assert.equal(calls.length, 0, 'Disabled accounts cannot send')
  } finally {
    db.pool.query = originalQuery
    globalThis.fetch = originalFetch
    ids.generate = originalGenerate
  }
})

after(() => db.pool.end())
