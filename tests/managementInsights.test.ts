import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import express from 'express'
import { activityInsight, DAY_MS, HOUR_MS, periodStart, type ActivityBucket } from '../shared/adminInsights'
import { activeElapsed } from '../src/os/activityClock'

const now = Date.UTC(2026, 10, 29, 12)
const bucket = (
  userId: string,
  appId: ActivityBucket['appId'],
  at: number,
  opens = 1,
  activeMs = 60_000,
): ActivityBucket => ({
  userId,
  appId,
  hour: Math.floor(at / HOUR_MS) * HOUR_MS,
  opens,
  activeMs,
  firstAt: at,
  lastAt: at,
})

test('activity windows fill UTC days, compare preceding periods, deduplicate days and retain zero-time opens', () => {
  const start = periodStart(now, 7)
  const rows = [
    bucket('a', 'notes', start - 1),
    bucket('a', 'notes', start),
    bucket('a', 'notes', start + 2 * HOUR_MS),
    bucket('a', 'journal', start + DAY_MS, 2, 0),
    bucket('a', 'notes', now - DAY_MS),
    bucket('a', 'notes', now + DAY_MS),
  ]
  const data = activityInsight(rows, 7, now)
  assert.equal(data.daily.length, 7)
  assert.equal(data.daily[0].day, '2026-11-23')
  assert.deepEqual(data.totals, { opens: 5, activeMs: 180_000, activeDays: 3, appsUsed: 2 })
  assert.equal(data.previous.opens, 1)
  assert.equal(data.daily[2].opens, 0)
  assert.equal(data.apps.find((a) => a.appId === 'notes')!.activeDays, 2)
  assert.equal(data.apps.find((a) => a.appId === 'journal')!.opens, 2)
  assert.equal(data.currentStreak, 1, 'an unfinished today preserves yesterday’s streak')
  assert.equal(data.longestStreak, 2)
  assert.equal(
    data.hours.reduce((n, ms) => n + ms, 0),
    data.totals.activeMs,
  )
  assert.deepEqual(activityInsight([], 90, now).totals, { opens: 0, activeMs: 0, activeDays: 0, appsUsed: 0 })
})

test('foreground clock excludes hidden time, idle tails, suspension, and clock reversal', () => {
  assert.equal(activeElapsed(0, 10_000, 0, true), 10_000)
  assert.equal(activeElapsed(55_000, 65_000, 0, true), 5_000)
  assert.equal(activeElapsed(65_000, 70_000, 0, true), 0)
  assert.equal(activeElapsed(0, 10_000, 0, false), 0)
  assert.equal(activeElapsed(0, 90_000, 80_000, true), 0)
  assert.equal(activeElapsed(20_000, 10_000, 0, true), 0)
})

process.env.DATABASE_URL = 'mysql://test:test@127.0.0.1/foxos_test'
const db = await import('../server/db')
const { adminRouter } = await import('../server/admin')
const { activityRouter, managementInsight } = await import('../server/managementInsights')
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

test('fleet insights count distinct users per app and day, and exclude deleted accounts', () => {
  const rows = [
    bucket('a', 'notes', now),
    bucket('a', 'notes', now - HOUR_MS),
    bucket('b', 'notes', now),
    bucket('a', 'journal', now),
    bucket('deleted', 'notes', now),
  ]
  const data = managementInsight(rows, ['a', 'b', 'new'], 7, now)
  assert.equal(data.dailyActive.at(-1)!.users, 2)
  assert.deepEqual(data.appAdoption, [
    { appId: 'notes', users: 2 },
    { appId: 'journal', users: 1 },
  ])
  assert.equal(data.activity.totals.opens, 4)
  assert.equal(data.users.find((u) => u.userId === 'new')!.activeDays, 0)
})

test('Management insights and session controls enforce roles, account boundaries, validation and safe serialization', async () => {
  const users = ['owner', 'regular', 'other'].map((id) => ({
    id,
    username: id,
    role: id === 'owner' ? 'superuser' : 'user',
    disabled_at: null,
    last_seen_at: now,
    created_at: 1,
    password_hash: 'never expose',
    must_change_password: 0,
    app_access: null,
    admin_note: '',
  }))
  const devices = ['owner', 'regular', 'other'].map((user_id) => ({
    user_id,
    token_hash: hash(user_id),
    created_at: now,
    expires_at: Date.now() + 30 * DAY_MS,
    last_seen_at: Date.now(),
    user_agent: 'Mozilla Chrome/123 Windows',
  }))
  const actions: string[] = [],
    writes: unknown[][] = []
  let readQueries = 0
  const original = db.pool.query
  db.pool.query = (async (sql: string, args: unknown[] = []) => {
    if (sql.startsWith('SELECT user_id, expires_at')) return [devices.filter((s) => s.token_hash === args[0]), []]
    if (sql.startsWith('SELECT * FROM foxos_users WHERE id')) return [users.filter((u) => u.id === args[0]), []]
    if (sql.startsWith('SELECT * FROM foxos_users ORDER')) return [users, []]
    if (sql.startsWith('SELECT user_id, COUNT')) return [devices.map((s) => ({ user_id: s.user_id, n: 1 })), []]
    if (sql.startsWith('SELECT token_hash, created_at')) return [devices.filter((s) => s.user_id === args[0]), []]
    if (sql.startsWith('DELETE FROM foxos_sessions WHERE user_id = ? AND token_hash = ?')) {
      const index = devices.findIndex((s) => s.user_id === args[0] && s.token_hash === args[1])
      if (index >= 0) devices.splice(index, 1)
      return [[], []]
    }
    if (sql.startsWith('INSERT INTO foxos_audit')) {
      actions.push(String(args[3]))
      return [[], []]
    }
    if (sql.startsWith('UPDATE foxos_users SET admin_note')) {
      users.find((u) => u.id === args[1])!.admin_note = String(args[0] ?? '')
      return [[], []]
    }
    if (sql.startsWith('UPDATE foxos_users SET last_seen_at')) return [[], []]
    if (sql.startsWith('INSERT INTO foxos_app_activity')) {
      writes.push(args)
      return [[], []]
    }
    if (sql.startsWith('SELECT user_id, app_id')) {
      readQueries++
      return [
        args[1] && args[1] !== 'regular'
          ? []
          : [
              {
                user_id: 'regular',
                app_id: 'notes',
                hour: Math.floor(Date.now() / HOUR_MS) * HOUR_MS,
                opens: '3',
                active_ms: '90000',
                first_at: now,
                last_at: now,
              },
            ],
        [],
      ]
    }
    if (sql.includes('UNION ALL')) {
      readQueries++
      assert.equal(sql.match(/FROM foxos_notes\b/g)?.length, 1, 'each collection is counted once')
      assert.ok(sql.includes('MAX(updated_at)'))
      return [[{ user_id: 'regular', collection: 'notes', records: '4', bytes: '2048', updatedAt: now }], []]
    }
    if (sql.startsWith('SELECT id, at, actor')) {
      assert.ok(sql.includes('WHERE actor_id = ? OR target_id = ?'))
      assert.equal(args[0], args[1])
      return [[], []]
    }
    throw new Error(`Unexpected SQL: ${sql}`)
  }) as typeof db.pool.query
  const app = express()
  app.use(express.json())
  app.use('/api/admin', adminRouter)
  app.use('/api/activity', activityRouter)
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const request = (path: string, as = 'owner', method = 'GET', body?: unknown) =>
    fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api${path}`, {
      method,
      headers: { Cookie: `foxos_session=${as}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  try {
    assert.equal((await request('/admin/insights', 'missing')).status, 401)
    for (const path of ['/admin/insights', '/admin/users/regular/insights'])
      assert.equal((await request(path, 'regular')).status, 403)
    assert.equal(readQueries, 0, 'analytics are not queried before authorization')
    assert.equal((await request('/admin/insights?days=10000')).status, 400)
    assert.equal((await request('/admin/insights?days=7&days=90')).status, 400)
    assert.equal((await request('/admin/users/missing/insights')).status, 404)
    const accounts = await (await request('/admin/users')).json()
    assert.equal(accounts.find((u: { id: string }) => u.id === 'regular').storageBytes, 2048)
    assert.equal(accounts.find((u: { id: string }) => u.id === 'other').storageBytes, 0)
    assert.ok(!JSON.stringify(accounts).includes('admin_note'))
    const response = await request('/admin/users/regular/insights?days=7')
    assert.equal(response.status, 200)
    const detail = await response.json()
    assert.equal(detail.activity.totals.opens, 3)
    assert.equal(detail.storage[0].bytes, 2048)
    assert.equal(detail.sessions[0].device, 'Chrome on Windows')
    assert.equal(detail.sessions[0].current, false)
    assert.ok(!JSON.stringify(detail).includes(hash('regular')), 'database token hashes are never exposed')
    assert.ok(!JSON.stringify(detail).includes('never expose'))
    const own = await (await request('/admin/users/owner/insights')).json()
    assert.equal(own.sessions[0].current, true)
    assert.equal((await request(`/admin/users/owner/sessions/${own.sessions[0].id}`, 'owner', 'DELETE')).status, 400)
    assert.equal((await request(`/admin/users/other/sessions/${detail.sessions[0].id}`, 'owner', 'DELETE')).status, 404)
    assert.equal(
      (await request(`/admin/users/regular/sessions/${detail.sessions[0].id}`, 'regular', 'DELETE')).status,
      403,
    )
    assert.equal(
      (await request(`/admin/users/regular/sessions/${detail.sessions[0].id}`, 'owner', 'DELETE')).status,
      204,
    )
    assert.ok(devices.some((s) => s.user_id === 'other'))
    assert.ok(actions.includes('user.sessionRevoke'))
    assert.equal((await request('/admin/users/other/note', 'owner', 'PUT', { note: 'x'.repeat(2001) })).status, 400)
    assert.equal((await request('/admin/users/other/note', 'other', 'PUT', { note: 'no' })).status, 403)
    assert.equal(
      (await request('/admin/users/other/note', 'owner', 'PUT', { note: ' Support follow-up ' })).status,
      200,
    )
    assert.equal(users[2].admin_note, 'Support follow-up')
    assert.ok(actions.includes('user.note'))
    const event = { appId: 'notes', opens: 1, activeMs: 10000 }
    assert.equal((await request('/activity', 'missing', 'POST', { events: [event] })).status, 401)
    assert.equal((await request('/activity', 'other', 'POST', { events: [event], userId: 'owner' })).status, 204)
    assert.equal((writes[0][0] as unknown[][])[0][0], 'other', 'identity always comes from the session')
    for (const events of [
      [{ ...event, appId: 'unknown' }],
      [{ ...event, appId: 'admin' }],
      [{ ...event, activeMs: -1 }],
      [{ ...event, activeMs: 60001 }],
      [event, event],
      [
        { ...event, activeMs: 40000 },
        { ...event, appId: 'journal', activeMs: 40000 },
      ],
    ]) {
      assert.ok([400, 403].includes((await request('/activity', 'other', 'POST', { events })).status))
    }
    assert.equal(writes.length, 1, 'invalid activity never reaches storage')
    for (let i = 0; i < 29; i++)
      assert.equal((await request('/activity', 'other', 'POST', { events: [event] })).status, 204)
    assert.equal((await request('/activity', 'other', 'POST', { events: [event] })).status, 429)
    assert.equal(writes.length, 30, 'rate limited activity is not stored')
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    db.pool.query = original
    await db.pool.end()
  }
})
