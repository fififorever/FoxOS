import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createIdGenerator } from '../server/idGenerator'
import { createIdPool, uid } from '../src/lib/id'
import { isUuid } from '../shared/ids'

test('ID reservations use HEP.gg with bounded concurrency and unique UUIDs', async () => {
  let active = 0
  let peak = 0
  const provider = createIdGenerator({
    username: 'foxos',
    token: 'test-token',
    fetcher: async (url, init) => {
      assert.equal(url, 'https://id.hep.gg/')
      assert.deepEqual(JSON.parse(String(init?.body)), { username: 'foxos', token: 'test-token', type: 'uuid' })
      active++
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 1))
      active--
      return Response.json({ id: randomUUID() })
    },
  })
  const ids = await provider.reserve(16)
  assert.equal(ids.length, 16)
  assert.equal(new Set(ids).size, 16)
  assert.ok(ids.every(isUuid))
  assert.ok(peak <= 4)
  assert.deepEqual(provider.status(), { remote: 16, local: 0, coolingDown: false })
  await assert.rejects(provider.reserve(100))
})

test('service failures use local UUIDs, hide response secrets, and retry after cooldown', async () => {
  let now = 0
  let requests = 0
  const warnings: string[] = []
  const provider = createIdGenerator({
    username: 'foxos',
    token: 'secret',
    now: () => now,
    warn: (s) => warnings.push(s),
    fetcher: async () => {
      requests++
      return requests === 1
        ? new Response('secret echoed by an upstream', { status: 401 })
        : Response.json({ id: randomUUID() })
    },
  })
  assert.ok(isUuid(await provider.generate()))
  assert.ok(isUuid(await provider.generate()))
  assert.equal(requests, 1)
  assert.equal(warnings.length, 1)
  assert.ok(!warnings.join().includes('secret'))
  now = 30_001
  assert.ok(isUuid(await provider.generate()))
  assert.equal(requests, 2)
  assert.equal(provider.status().remote, 1)
})

test('malformed and duplicate upstream IDs cannot corrupt new records', async () => {
  const malformed = createIdGenerator({
    username: 'foxos',
    token: 'test',
    warn: () => undefined,
    fetcher: async () => Response.json({ id: '<script>oops</script>' }),
  })
  assert.ok(isUuid(await malformed.generate()))
  const repeated = randomUUID()
  const duplicates = createIdGenerator({
    username: 'foxos',
    token: 'test',
    fetcher: async () => Response.json({ id: repeated }),
  })
  assert.equal(new Set(await duplicates.reserve(8)).size, 8)
  const local = createIdGenerator({
    fetcher: async () => {
      throw new Error('Must not call an unconfigured provider')
    },
  })
  assert.ok(isUuid(await local.generate()))
})

test('browser ID pool consumes reservations once and shares concurrent refill work', async () => {
  const values = Array.from({ length: 16 }, () => randomUUID())
  let requests = 0
  const pool = createIdPool(async () => {
    requests++
    return values.slice()
  })
  await Promise.all([pool.refill(16), pool.refill(16)])
  assert.equal(requests, 1)
  assert.equal(pool.take(), values[15])
  assert.equal(pool.take(), values[14])
  assert.ok(isUuid(uid()), 'local mode remains usable without a pool or server')
})

test('browser pool recovers from failed or malformed reservations without retry loops', async () => {
  let now = 0
  let requests = 0
  const pool = createIdPool(
    async () => {
      requests++
      return requests === 1 ? ['invalid'] : [randomUUID()]
    },
    () => now,
  )
  await pool.refill()
  assert.equal(pool.take(), undefined)
  await pool.refill()
  assert.equal(requests, 1)
  now = 30_001
  await pool.refill()
  assert.ok(isUuid(pool.take()))
})
