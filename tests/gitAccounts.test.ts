import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import express from 'express'
import type { UserRow } from '../server/db'

process.env.DATABASE_URL = 'mysql://test:test@127.0.0.1/foxos_test'
process.env.WIDGET_SECRET_KEY = Buffer.alloc(32, 7).toString('base64')
process.env.GITEA_TOKEN = 'legacy-owner-token-must-never-be-used'
process.env.GITEA_URL = 'https://gitea.test'
const db = await import('../server/db')
const { gitRouter } = await import('../server/git')

test('Gitea credentials, cached repositories and write actions are isolated by signed-in account', async () => {
  const tokens = new Map<string, string>()
  const users = new Map<string, UserRow>(
    ['alice', 'bob', 'unconnected'].map((id) => [
      id,
      {
        id,
        username: id,
        role: 'user',
        password_hash: '',
        created_at: 1,
        disabled_at: null,
        must_change_password: 0,
        last_seen_at: Date.now(),
        app_access: null,
      },
    ]),
  )
  const sessions = new Map([...users.keys()].map((id) => [createHash('sha256').update(id).digest('hex'), id]))
  const query = db.pool.query
  db.pool.query = (async (sql: string, values: unknown[] = []) => {
    if (sql.startsWith('SELECT user_id, expires_at')) {
      const id = sessions.get(String(values[0]))
      return [id ? [{ user_id: id, expires_at: Date.now() + 30 * 86400000 }] : [], []]
    }
    if (sql.startsWith('SELECT * FROM foxos_users WHERE id'))
      return [[users.get(String(values[0]))].filter(Boolean), []]
    if (sql.startsWith('SELECT token FROM foxos_gitea')) {
      const token = tokens.get(String(values[0]))
      return [token ? [{ token }] : [], []]
    }
    if (sql.startsWith('INSERT INTO foxos_gitea')) {
      tokens.set(String(values[0]), String(values[1]))
      return [{ affectedRows: 1 }, []]
    }
    if (sql.startsWith('DELETE FROM foxos_gitea')) {
      tokens.delete(String(values[0]))
      return [{ affectedRows: 1 }, []]
    }
    throw new Error('Unexpected query: ' + sql)
  }) as typeof db.pool.query
  const realFetch = globalThis.fetch
  const upstream: { token: string; path: string; method: string }[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url)
    if (url.hostname !== 'gitea.test') return realFetch(input, init)
    const token = new Headers(init?.headers).get('Authorization')?.replace('token ', '') || ''
    upstream.push({ token, path: url.pathname, method: init?.method || 'GET' })
    assert.notEqual(token, process.env.GITEA_TOKEN)
    const name =
      token === 'alice-token' ? 'alice' : token === 'alice-v2' ? 'alice-new' : token === 'bob-token' ? 'bob' : null
    if (!name) return Response.json({ message: 'bad credentials' }, { status: 401 })
    const path = url.pathname.replace('/api/v1', '')
    if (path === '/user')
      return Response.json({ login: name, html_url: `https://gitea.test/${name}`, created: '2020-01-01' })
    if (path === '/user/emails') return Response.json([{ email: `${name}@test.example` }])
    if (path === '/user/repos')
      return Response.json([
        {
          full_name: `${name}/private`,
          name: 'private',
          owner: { login: name },
          description: 'Private repository',
          html_url: `https://gitea.test/${name}/private`,
          language: 'TypeScript',
          default_branch: 'main',
          private: true,
          archived: false,
          updated_at: '2026-01-01',
        },
      ])
    if (path.includes('/activities/feeds')) return Response.json([])
    if (!path.startsWith(`/repos/${name}/private/`)) return Response.json({}, { status: 403 })
    if (path.endsWith('.diff')) return new Response(`diff for ${name}`)
    if (init?.method === 'POST') return Response.json({ ok: true })
    if (path.endsWith('/branches')) return Response.json([{ name: 'main' }])
    if (path.endsWith('/commits'))
      return Response.json([
        {
          sha: name,
          html_url: `https://gitea.test/${name}/commit`,
          commit: {
            message: name + ' private change',
            author: { name, email: `${name}@test.example`, date: '2026-01-01' },
          },
          author: { login: name },
        },
      ])
    throw new Error('Unexpected Gitea path: ' + path)
  }) as typeof fetch
  const app = express()
  app.use(express.json())
  app.use('/git', gitRouter)
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const port = (server.address() as { port: number }).port
  const request = (path: string, user = 'alice', method = 'GET', json?: unknown) =>
    realFetch(`http://127.0.0.1:${port}/git${path}`, {
      method,
      headers: { Cookie: `foxos_session=${user}`, 'Content-Type': 'application/json' },
      body: json === undefined ? undefined : JSON.stringify(json),
    })
  const repos = async (user: string) => {
    const response = await request('/repos', user)
    assert.equal(response.status, 200)
    return ((await response.json()) as { fullName: string }[]).map((r) => r.fullName)
  }
  try {
    assert.equal((await request('/repos', 'missing')).status, 401)
    assert.equal(
      (await request('/repos', 'unconnected')).status,
      503,
      'a configured legacy server token never grants repository access',
    )
    assert.equal(((await (await request('/status', 'unconnected')).json()) as { available: boolean }).available, false)
    for (const user of ['alice', 'bob']) {
      const response = await request('/connection', user, 'PUT', { token: `${user}-token`, userId: 'alice' })
      assert.equal(response.status, 200)
      assert.ok(!JSON.stringify(await response.json()).includes(`${user}-token`))
      assert.ok(tokens.get(user)?.startsWith('v1.'))
      assert.ok(!tokens.get(user)?.includes(`${user}-token`))
    }
    assert.deepEqual(await Promise.all([repos('alice'), repos('bob'), repos('alice')]), [
      ['alice/private'],
      ['bob/private'],
      ['alice/private'],
    ])
    for (const user of ['alice', 'bob']) {
      const status = (await (await request('/status', user)).json()) as { username: string }
      assert.equal(status.username, user)
      assert.ok(!JSON.stringify(status).includes(`${user}-token`))
      const commits = (await (await request(`/repos/${user}/private/commits`, user)).json()) as {
        authorName: string
        mine: boolean
      }[]
      assert.equal(commits[0].authorName, user)
      assert.equal(commits[0].mine, true)
      assert.equal((await request(`/repos/${user}/private/explore?view=branches`, user)).status, 200)
      assert.match(
        await (await request(`/repos/${user}/private/diff?base=main&head=feature`, user)).text(),
        new RegExp(user),
      )
      assert.equal(
        (await request(`/repos/${user}/private/review`, user, 'POST', { number: 1, event: 'APPROVED', body: '' }))
          .status,
        200,
      )
      assert.equal(
        (
          await request(`/repos/${user}/private/branch`, user, 'POST', {
            old_branch_name: 'main',
            new_branch_name: 'feature',
          })
        ).status,
        200,
      )
    }
    for (const suffix of ['commits', 'explore?view=branches', 'diff?pull=1'])
      assert.equal((await request(`/repos/alice/private/${suffix}`, 'bob')).status, 404)
    assert.equal(
      (await request('/repos/alice/private/review', 'bob', 'POST', { number: 1, event: 'APPROVED', body: '' })).status,
      404,
    )
    assert.equal((await request('/connection', 'alice', 'PUT', { token: 'invalid' })).status, 502)
    assert.deepEqual(await repos('alice'), ['alice/private'], 'failed replacement preserves the working connection')
    assert.equal((await request('/connection', 'alice', 'PUT', { token: 'alice-v2' })).status, 200)
    assert.deepEqual(
      await repos('alice'),
      ['alice-new/private'],
      'rotation cannot reuse old account or repository caches',
    )
    assert.deepEqual(await repos('bob'), ['bob/private'])
    assert.equal((await request('/connection', 'alice', 'DELETE')).status, 204)
    assert.equal((await request('/repos', 'alice')).status, 503)
    assert.deepEqual(await repos('bob'), ['bob/private'])
    assert.ok(
      upstream
        .filter((r) => r.method === 'POST' && r.path.includes('/repos/alice/'))
        .every((r) => r.token === 'alice-token'),
    )
    users.get('bob')!.app_access = JSON.stringify({ developer: false, widgets: false })
    assert.equal((await request('/status', 'bob')).status, 403)
  } finally {
    globalThis.fetch = realFetch
    db.pool.query = query
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    await db.pool.end()
  }
})
