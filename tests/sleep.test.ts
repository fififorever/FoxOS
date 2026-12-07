import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CheckIn } from '../shared/care/models'
import { formatSleepDuration, readSleepTime } from '../src/apps/sleep/sleep'
import { checkInStore } from '../src/os/care/stores'
import { logBedtime, rateSleep, saveSleepTimes, sleepStore, type SleepLog } from '../src/os/sleep/store'
import { initStorage } from '../src/os/storage'

const zone = 'America/Los_Angeles'

test('sleep edits preserve exact tap times and reject skipped local clock times', () => {
  const secondOneThirty = Date.parse('2024-11-03T09:30:25Z')
  assert.equal(readSleepTime('2024-11-03T01:30', zone, secondOneThirty), secondOneThirty)
  assert.equal(readSleepTime('2024-03-10T02:30', zone), null)
  assert.equal(readSleepTime('2024-02-30T08:00', zone), null)
  assert.equal(readSleepTime('2024-03-10T07:15', zone), Date.parse('2024-03-10T14:15:00Z'))
})

test('an open bedtime survives a reload and failed wake-up, then completes only once', async (t) => {
  const originalFetch = globalThis.fetch
  const saved = new Map<string, SleepLog>()
  const checkIns = new Map<string, CheckIn>()
  let failNextSave = false
  globalThis.fetch = async (input, init) => {
    const path = String(input)
    if (path === '/api/health') return Response.json({ ok: true, backend: 'mariadb' })
    if (path === '/api/sleeplogs') return Response.json([...saved.values()])
    if (path === '/api/checkins') return Response.json([...checkIns.values()])
    if (path === '/api/sleeplogs/put') {
      if (failNextSave) {
        failNextSave = false
        return Response.json({ error: 'Storage unavailable' }, { status: 503 })
      }
      for (const record of JSON.parse(String(init?.body)) as SleepLog[]) saved.set(record.id, record)
      return new Response(null, { status: 204 })
    }
    if (path === '/api/checkins/put') {
      for (const record of JSON.parse(String(init?.body)) as CheckIn[]) checkIns.set(record.id, record)
      return new Response(null, { status: 204 })
    }
    throw new Error(`Unexpected request: ${path}`)
  }
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  await initStorage()
  await sleepStore.load()
  const bedtimeAt = Date.parse('2024-03-10T06:45:34Z')
  const wakeAt = Date.parse('2024-03-10T14:15:34Z')
  const bedtime = await logBedtime(bedtimeAt, zone)
  sleepStore.setState({ items: [], loaded: false })
  await sleepStore.load()
  assert.equal(sleepStore.get(bedtime.id)?.wakeAt, null)

  failNextSave = true
  const times = { id: bedtime.id, bedtimeAt, wakeAt, timezone: zone }
  await assert.rejects(saveSleepTimes(times), /Storage unavailable/)
  assert.equal(sleepStore.get(bedtime.id)?.wakeAt, null)
  assert.equal(saved.get(bedtime.id)?.wakeAt, null)
  const completed = await saveSleepTimes(times)
  assert.equal(completed.day, '2024-03-10')
  assert.equal(formatSleepDuration(completed.wakeAt - completed.bedtimeAt), '7h 30m')
  assert.equal(saved.size, 1)
  await assert.rejects(saveSleepTimes({ ...times, id: undefined }), /already exists/)

  await rateSleep(completed.id, 4, true)
  assert.equal(saved.get(completed.id)?.quality, 4)
  const day = completed.day
  checkIns.set(day, {
    id: day,
    day,
    created: wakeAt,
    modified: wakeAt,
    mood: 3,
    sleep: 4,
    energy: null,
    anxiety: null,
    note: '',
  })
  await checkInStore.load()
  await rateSleep(completed.id, null, true)
  assert.equal(checkIns.get(day)?.sleep, null, 'The existing check-in owns the rating, including an explicit clear')
  assert.equal(checkIns.get(day)?.mood, 3)
  assert.equal(saved.size, 1)
})
