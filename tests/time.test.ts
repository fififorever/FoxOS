import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromLocalInput, toLocalInput, formatRelative, notificationTime } from '../src/lib/time'

test('shared datetime inputs preserve care timezone and daylight saving transitions', () => {
  for (const [instant, wallClock] of [
    ['2026-03-08T09:30:00Z', '2026-03-08T01:30'],
    ['2026-03-08T10:30:00Z', '2026-03-08T03:30'],
    ['2026-11-01T10:30:00Z', '2026-11-01T02:30'],
  ]) {
    const ms = Date.parse(instant)
    assert.equal(toLocalInput(ms, 'America/Los_Angeles'), wallClock)
    assert.equal(fromLocalInput(wallClock, 'America/Los_Angeles'), ms)
  }
  assert.equal(toLocalInput(Date.parse('2026-12-31T23:30:00Z'), 'Asia/Tokyo'), '2027-01-01T08:30')
  for (const value of ['', '2026-01-01', '2026-01-01T01:02:03', 'not a date'])
    assert.equal(fromLocalInput(value, 'UTC'), null)
})

test('shared relative times retain rounding, missing values, and notification date cutoffs', () => {
  const now = Date.parse('2026-11-26T12:00:00Z')
  assert.equal(formatRelative(null, now), '-')
  assert.equal(formatRelative(now + 29_000, now), 'now')
  assert.equal(formatRelative(now + 30_000, now), 'in 1 min')
  assert.equal(formatRelative(now - 90 * 60_000, now), '2 h ago')
  assert.equal(formatRelative(now + 3 * 86_400_000, now), 'in 3 days')
  assert.equal(notificationTime(now - 59_000, now), 'now')
  assert.equal(notificationTime(now - 60_000, now), '1m ago')
  assert.equal(notificationTime(now - 3_600_000, now), '1h ago')
  assert.equal(notificationTime(now - 86_400_000, now), new Date(now - 86_400_000).toLocaleDateString())
})
