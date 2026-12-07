import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import express from 'express'
import type { UserRow } from '../server/db'

// An in-memory SQL boundary exercises the real routers without connecting to a database.
process.env.DATABASE_URL = 'mysql://test:test@127.0.0.1/foxos_test'
const db = await import('../server/db')
const { appPolicy, loadAppPolicy, requireApp, usersWithApp } = await import('../server/appAccess')
const { authRouter, hashPassword, requireAuth } = await import('../server/auth')
const { adminRouter } = await import('../server/admin')
const { idsRouter } = await import('../server/ids')
const { drainWorkers } = await import('../server/workers')

test('Management API enforces roles, inherited app access, validation, audit, and required passwords', async (t) => {
  const users = new Map<string, UserRow>(
    ['owner', 'regular'].map((id) => [
      id,
      {
        id,
        username: id,
        role: id === 'owner' ? 'superuser' : 'user',
        created_at: 1,
        password_hash: '',
        disabled_at: null,
        must_change_password: 0,
        last_seen_at: Date.now(),
        app_access: null,
      },
    ]),
  )
  users.get('regular')!.password_hash = await hashPassword('current-password')
  const settings = new Map([['apps.disabledByDefault', '["notes"]']])
  const actions: string[] = []
  const revoked: string[] = []
  const sessions = new Map(['owner', 'regular'].map((id) => [createHash('sha256').update(id).digest('hex'), id]))
  const originalQuery = db.pool.query
  db.pool.query = (async (query: string, args: unknown[] = []) => {
    if (query.startsWith('SELECT user_id, expires_at')) {
      const id = sessions.get(String(args[0]))
      return [id ? [{ user_id: id, expires_at: Date.now() + 30 * 86400_000 }] : [], []]
    }
    if (query.startsWith('SELECT * FROM foxos_users WHERE id'))
      return [[users.get(String(args[0]))].filter(Boolean), []]
    if (query.startsWith('SELECT * FROM foxos_users WHERE username'))
      return [[...users.values()].filter((u) => u.username === args[0]), []]
    if (query.startsWith('SELECT * FROM foxos_users ORDER BY')) return [[...users.values()], []]
    if (query.startsWith('SELECT COUNT(*) AS n FROM foxos_users')) return [[{ n: users.size }], []]
    if (query.startsWith('SELECT value FROM foxos_server_settings'))
      return [settings.has(String(args[0])) ? [{ value: settings.get(String(args[0])) }] : [], []]
    if (query.startsWith('INSERT INTO foxos_server_settings')) {
      settings.set(String(args[0]), String(args[1]))
      return [[], []]
    }
    if (query.startsWith('DELETE FROM foxos_server_settings')) {
      settings.delete(String(args[0]))
      return [[], []]
    }
    if (query.startsWith('INSERT INTO foxos_users')) {
      const [id, username, password_hash, created_at, role, must_change_password] = args as [
        string,
        string,
        string,
        number,
        UserRow['role'],
        number,
      ]
      users.set(id, {
        id,
        username,
        password_hash,
        created_at,
        role,
        must_change_password,
        disabled_at: null,
        last_seen_at: Date.now(),
        app_access: null,
      })
      return [[], []]
    }
    if (query.startsWith('INSERT INTO foxos_sessions')) {
      sessions.set(String(args[0]), String(args[1]))
      return [[], []]
    }
    if (query.startsWith('UPDATE foxos_users SET')) {
      const id = String(args.at(-1))
      const user = users.get(id)!
      const keys = query
        .match(/SET (.+) WHERE/)![1]
        .split(', ')
        .map((s) => s.split(' = ')[0])
      const patch = Object.fromEntries(keys.map((key, i) => [key, args[i]]))
      if (patch.username && [...users.values()].some((u) => u.id !== id && u.username === patch.username))
        throw Object.assign(new Error('Duplicate'), { code: 'ER_DUP_ENTRY' })
      users.set(id, { ...user, ...patch })
      return [[], []]
    }
    if (query.startsWith('SELECT COALESCE(SUM')) return [[{ bytes: 0 }], []]
    if (query.startsWith('SELECT user_id, COUNT')) return [[...users.keys()].map((user_id) => ({ user_id, n: 1 })), []]
    if (query.startsWith('INSERT INTO foxos_audit')) {
      actions.push(String(args[3]))
      if (args[3] === 'settings.serverNotifications') assert.match(String(args[6]), /^(Saved|Removed) webhook$/)
      return [[], []]
    }
    if (query.startsWith('DELETE FROM foxos_sessions WHERE user_id')) {
      revoked.push(String(args[0]))
      return [[], []]
    }
    throw new Error(`Unexpected SQL: ${query}`)
  }) as typeof db.pool.query
  const app = express()
  app.use(express.json())
  app.use('/api/admin', adminRouter)
  app.use('/api/auth', authRouter)
  app.use('/api/ids', idsRouter)
  app.get('/api/workouts/check', requireAuth, requireApp('workouts'), (_req, res) => res.json({ ok: true }))
  app.get('/api/notes/check', requireAuth, requireApp('notes'), (_req, res) => res.json({ ok: true }))
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const port = (server.address() as { port: number }).port
  const apiFetch = globalThis.fetch
  const webhookUrl = 'https://1.1.1.1/server-notifications/fixture-token'
  let webhookStatus = 204
  const notifications: { event: string; user?: { username: string } }[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.href, webhookUrl)
    assert.equal(init.redirect, 'error')
    if (webhookStatus !== 204)
      return new Response('This webhook response contains fixture-token', { status: webhookStatus })
    notifications.push(JSON.parse(String(init.body)))
    return new Response(null, { status: 204 })
  })
  const request = (path: string, as = 'owner', json?: unknown, method = json === undefined ? 'GET' : 'PUT') =>
    apiFetch(`http://127.0.0.1:${port}/api${path}`, {
      method,
      headers: { Cookie: `foxos_session=${as}`, 'Content-Type': 'application/json' },
      body: json === undefined ? undefined : JSON.stringify(json),
    })
  try {
    await loadAppPolicy()
    assert.deepEqual(appPolicy(), { disabledByDefault: ['notes'], disabledForEveryone: [] })
    assert.equal((await request('/admin/apps', 'missing')).status, 401)
    assert.equal((await request('/admin/apps', 'regular')).status, 403)
    assert.equal((await request('/ids/reserve', 'missing', { count: 16 }, 'POST')).status, 401)
    assert.equal((await request('/ids/reserve', 'regular', { count: 0 }, 'POST')).status, 400)
    for (let batch = 0; batch < 4; batch++) {
      const reserved = await request('/ids/reserve', 'regular', { count: 64 }, 'POST')
      assert.equal(reserved.status, 200)
      assert.equal(((await reserved.json()) as { ids: string[] }).ids.length, 64)
    }
    assert.equal((await request('/ids/reserve', 'regular', { count: 1 }, 'POST')).status, 429)
    assert.equal((await request('/admin/apps', 'owner', { disabledByDefault: ['settings'] })).status, 400)
    assert.equal((await request('/admin/apps', 'owner', { disabledByDefault: ['unknown'] })).status, 400)
    assert.equal((await request('/admin/apps', 'owner', { disabledByDefault: ['notes'] })).status, 200)
    assert.deepEqual(appPolicy().disabledByDefault, ['notes'])
    assert.equal((await request('/notes/check', 'regular')).status, 403)
    assert.equal((await request('/notes/check', 'owner')).status, 200)
    assert.equal((await request('/admin/users/regular/apps', 'owner', { overrides: { notes: true } })).status, 200)
    assert.equal((await request('/notes/check', 'regular')).status, 200)
    assert.equal((await request('/admin/users/regular/apps', 'owner', { overrides: { notes: 'true' } })).status, 400)
    assert.equal((await request('/admin/users/owner/apps', 'owner', { overrides: { notes: false } })).status, 400)
    assert.equal((await request('/admin/users/missing/apps', 'owner', { overrides: {} })).status, 404)
    assert.equal((await request('/admin/users/regular/apps', 'owner', { overrides: {} })).status, 200)
    assert.equal((await request('/notes/check', 'regular')).status, 403, 'removing overrides restores the default')

    const workouts = (role: string) => request('/workouts/check', role)
    assert.equal((await workouts('regular')).status, 200)
    assert.equal((await request('/admin/users/regular/apps', 'owner', { overrides: { workouts: false } })).status, 200)
    assert.equal((await workouts('regular')).status, 403)
    assert.equal((await workouts('owner')).status, 200)
    assert.equal((await request('/admin/users/regular/apps', 'owner', { overrides: { workouts: true } })).status, 200)
    assert.equal(
      (await request('/admin/apps', 'regular', { disabledByDefault: [], disabledForEveryone: ['workouts'] })).status,
      403,
    )
    assert.equal(
      (await request('/admin/apps', 'owner', { disabledByDefault: [], disabledForEveryone: ['settings'] })).status,
      400,
    )
    assert.equal(
      (await request('/admin/apps', 'owner', { disabledByDefault: ['notes'], disabledForEveryone: ['workouts'] }))
        .status,
      200,
    )
    await loadAppPolicy()
    assert.deepEqual(appPolicy(), { disabledByDefault: ['notes'], disabledForEveryone: ['workouts'] })
    for (const account of ['regular', 'owner']) {
      assert.equal((await workouts(account)).status, 403)
      const status = (await (await request('/auth/status', account)).json()) as { user: { disabledApps: string[] } }
      assert.ok(status.user.disabledApps.includes('workouts'))
      assert.ok(!status.user.disabledApps.includes('health'))
    }
    assert.deepEqual(
      await usersWithApp('workouts'),
      [],
      'the reminder worker cannot select accounts with access disabled',
    )
    assert.equal((await request('/admin/apps', 'owner', { disabledByDefault: ['notes'] })).status, 200)
    assert.equal(
      (await workouts('owner')).status,
      403,
      'an older client saving defaults preserves the server-wide restriction',
    )
    assert.equal(
      (await request('/admin/apps', 'owner', { disabledByDefault: ['notes'], disabledForEveryone: [] })).status,
      200,
    )
    const restored = await workouts('regular')
    assert.equal(restored.status, 200)
    assert.deepEqual(await restored.json(), { ok: true })

    assert.equal((await request('/admin/users/regular/rename', 'owner', { username: 'renamed' }, 'POST')).status, 200)
    assert.equal(users.get('regular')!.username, 'renamed')
    assert.equal((await request('/admin/users/regular/rename', 'owner', { username: 'owner' }, 'POST')).status, 409)
    assert.equal((await request('/admin/users/owner/rename', 'owner', { username: 'newname' }, 'POST')).status, 400)
    assert.equal((await request('/admin/users/regular/require-password', 'owner', {}, 'POST')).status, 200)
    assert.ok(revoked.includes('regular'))
    assert.equal((await request('/notes/check', 'regular')).status, 403)
    assert.equal(
      (await request('/auth/password', 'regular', { current: 'current-password', next: 'current-password' }, 'POST'))
        .status,
      400,
    )
    assert.equal(
      (await request('/auth/password', 'regular', { current: 'current-password', next: 'new-password' }, 'POST'))
        .status,
      204,
    )
    assert.equal(users.get('regular')!.must_change_password, 0)
    assert.ok(
      actions.includes('settings.apps') &&
        actions.includes('user.apps') &&
        actions.includes('user.rename') &&
        actions.includes('user.requirePassword'),
    )

    const settingsPath = '/admin/settings'
    const webhookPath = `${settingsPath}/server-notifications`
    const testWebhook = (as = 'owner') => request(`${webhookPath}/test`, as, undefined, 'POST')
    assert.equal((await request(settingsPath, 'regular')).status, 403)
    assert.equal((await request(webhookPath, 'missing', { webhookUrl })).status, 401)
    assert.equal((await request(webhookPath, 'regular', { webhookUrl })).status, 403)
    assert.equal((await testWebhook('regular')).status, 403)
    assert.equal((await testWebhook()).status, 409)
    assert.equal((await request(webhookPath, 'owner', { webhookUrl: 'https://localhost/notifications' })).status, 400)
    assert.equal((await request(webhookPath, 'owner', { webhookUrl: 'http://example.com/notifications' })).status, 400)
    const saved = await request(webhookPath, 'owner', { webhookUrl })
    assert.equal(saved.status, 200)
    assert.deepEqual(await saved.json(), { serverNotificationsConfigured: true })
    const serverSettings = await request(settingsPath)
    assert.equal(serverSettings.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await serverSettings.json(), { allowSignup: null, serverNotificationsConfigured: true })

    webhookStatus = 404
    const failedTest = await testWebhook()
    assert.equal(failedTest.status, 502)
    assert.deepEqual(await failedTest.json(), { error: 'The webhook returned HTTP 404.' })
    webhookStatus = 204
    assert.equal((await testWebhook()).status, 204)

    assert.equal((await request(settingsPath, 'owner', { allowSignup: true })).status, 200)
    assert.equal(
      (
        await request(
          '/auth/register',
          'missing',
          { username: 'self-registered', password: 'new-user-password' },
          'POST',
        )
      ).status,
      201,
    )
    assert.equal((await request('/admin/users', 'owner', { username: 'staff-created' }, 'POST')).status, 201)

    const removed = await request(webhookPath, 'owner', { webhookUrl: null })
    assert.equal(removed.status, 200)
    assert.deepEqual(await removed.json(), { serverNotificationsConfigured: false })
    assert.equal((await testWebhook()).status, 409)
    assert.equal((await request(settingsPath, 'owner', { allowSignup: null })).status, 200)
    assert.equal(actions.filter((action) => action === 'settings.serverNotifications').length, 2)
    await drainWorkers()
    assert.deepEqual(
      notifications.map(({ event, user }) => [event, user?.username]),
      [
        ['server.test', undefined],
        ['user.signed_up', 'self-registered'],
        ['user.created_by_admin', 'staff-created'],
      ],
    )
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    db.pool.query = originalQuery
    await db.pool.end()
  }
})
