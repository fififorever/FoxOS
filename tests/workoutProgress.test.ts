import assert from 'node:assert/strict'
import { test } from 'node:test'
import { workoutProgress } from '../src/apps/workouts/progress'
import type { WorkoutLog } from '../src/os/workouts/store'

const log = (id: string, day: string, patch: Partial<WorkoutLog> = {}): WorkoutLog => ({
  id,
  day,
  created: 1,
  modified: 1,
  workoutId: 'legs',
  name: 'Leg raises',
  sets: 3,
  amount: 25,
  unit: 'reps',
  notes: '',
  ...patch,
})

test('fills rest days and handles month boundaries, backdated entries and future logs', () => {
  const data = workoutProgress(
    [log('a', '2026-02-28'), log('b', '2026-03-02'), log('c', '2026-03-03'), log('d', '2026-02-27')],
    '2026-03-02',
    3,
  )
  assert.deepEqual(
    data.days.map((d) => [d.day, d.sessions]),
    [
      ['2026-02-28', 1],
      ['2026-03-01', 0],
      ['2026-03-02', 1],
    ],
  )
  assert.equal(data.activeDays, 2)
})

test('volume filters keep units separate and multiply actual sets by amount', () => {
  const logs = [
    log('a', '2026-03-02'),
    log('b', '2026-03-02', { unit: 'minutes', amount: 5 }),
    log('c', '2026-03-02', { workoutId: 'arms', sets: 2, amount: 10 }),
  ]
  assert.equal(workoutProgress(logs, '2026-03-02', 28, '', 'reps').days.at(-1)?.volume, 95)
  assert.equal(workoutProgress(logs, '2026-03-02', 28, 'legs', 'reps').days.at(-1)?.volume, 75)
  assert.equal(workoutProgress(logs, '2026-03-02', 28).days.at(-1)?.sessions, 3)
  assert.equal(workoutProgress(logs, '2026-03-02', 28).days.at(-1)?.volume, 0)
})

test('empty selections and invalid amounts produce finite empty buckets', () => {
  const data = workoutProgress([log('a', '2026-03-02', { amount: NaN })], '2026-03-02', 28, '', 'reps')
  assert.equal(data.activeDays, 0)
  assert.equal(data.days.length, 28)
  assert.ok(data.days.every((d) => d.volume === 0 && d.sets === 0))
})
