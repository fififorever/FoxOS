import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  nextReminderDate,
  reminderCompletion,
  reminderDueAt,
  reminderInView,
  reminderRepeatLabel,
  reminderSlot,
  runReminders,
  validReminderDate,
  type Reminder,
  type ReminderRepeat,
  type ReminderState,
} from '../shared/reminders.ts'
import { defaultCareSettings } from '../shared/care/models.ts'
import type { CareCollection, CareRepo, Outgoing } from '../shared/care/engine.ts'

const zone = 'America/Los_Angeles'
const reminder = (patch: Partial<Reminder> = {}): Reminder => ({
  id: 'pick-up',
  created: 1,
  modified: 1,
  title: 'Pick up groceries',
  notes: 'Milk and bread',
  listId: 'inbox',
  dueDate: '2026-11-21',
  dueTime: '15:30',
  flagged: false,
  completedAt: null,
  ...patch,
})

const repeating = (frequency: ReminderRepeat['frequency'], date: string, interval = 1) =>
  reminder({ dueDate: date, dueTime: '09:00', repeat: { frequency, interval, anchorDate: date } })

test('repeats advance on their scheduled cadence, including intervals and weekdays', () => {
  const now = Date.parse('2026-11-21T10:00:00-08:00')
  assert.equal(nextReminderDate(repeating('daily', '2026-11-21'), zone, now), '2026-11-22')
  assert.equal(nextReminderDate(repeating('daily', '2026-11-21', 3), zone, now), '2026-11-24')
  assert.equal(nextReminderDate(repeating('weekly', '2026-11-21', 2), zone, now), '2026-12-05')
  assert.equal(nextReminderDate(repeating('weekdays', '2026-11-20'), zone, now), '2026-11-23')
  assert.equal(
    nextReminderDate(repeating('weekdays', '2026-11-23'), zone, Date.parse('2026-11-23T10:00:00-08:00')),
    '2026-11-24',
  )
  assert.equal(reminderRepeatLabel(repeating('weekly', '2026-11-21', 2).repeat), 'Every 2 weeks')
})

test('late completion skips missed occurrences while retaining a later time today', () => {
  const item = repeating('daily', '2020-01-01')
  assert.equal(nextReminderDate(item, zone, Date.parse('2026-11-21T08:00:00-08:00')), '2026-11-21')
  assert.equal(nextReminderDate(item, zone, Date.parse('2026-11-21T09:00:00-08:00')), '2026-11-22')
  assert.equal(
    nextReminderDate(repeating('weekdays', '2026-11-20'), zone, Date.parse('2026-11-23T08:00:00-08:00')),
    '2026-11-23',
  )
  assert.equal(
    nextReminderDate(repeating('monthly', '2024-01-31'), zone, Date.parse('2026-11-21T10:00:00-08:00')),
    '2026-11-30',
  )
})

test('monthly and yearly repeats preserve their original day through short months and leap years', () => {
  let monthly = repeating('monthly', '2027-01-31')
  const feb = nextReminderDate(monthly, zone, Date.parse('2027-01-31T10:00:00-08:00'))
  assert.equal(feb, '2027-02-28')
  monthly = { ...monthly, dueDate: feb }
  assert.equal(nextReminderDate(monthly, zone, Date.parse('2027-02-28T10:00:00-08:00')), '2027-03-31')
  let yearly = repeating('yearly', '2024-02-29')
  for (const [year, expected] of [
    [2025, '2025-02-28'],
    [2026, '2026-02-28'],
    [2027, '2027-02-28'],
    [2028, '2028-02-29'],
  ] as const) {
    const date = nextReminderDate(yearly, zone, Date.parse(`${yearly.dueDate}T10:00:00-08:00`))
    assert.equal(date, expected, `Leap-year schedule in ${year}`)
    yearly = { ...yearly, dueDate: date }
  }
})

test('completion preserves history and settings, with stable successors and no duplicates after restore', () => {
  const item = { ...repeating('daily', '2026-03-07'), flagged: true, listId: 'personal' }
  const { current, next } = reminderCompletion(item, zone, Date.parse('2026-03-07T10:00:00-08:00'))
  assert.equal(current.dueDate, item.dueDate)
  assert.ok(current.completedAt)
  assert.equal(next?.dueDate, '2026-03-08')
  assert.equal(next?.dueTime, '09:00')
  assert.equal(next?.flagged, true)
  assert.equal(next?.listId, 'personal')
  assert.equal(next?.notes, item.notes)
  assert.equal(next?.completedAt, null)
  assert.equal(reminderDueAt(next!, zone), Date.parse('2026-03-08T16:00:00Z'))
  const anotherClient = reminderCompletion(item, zone, Date.parse('2026-03-07T10:01:00-08:00'))
  assert.equal(next?.id, anotherClient.next?.id)
  const restored = reminderCompletion(current, zone, Date.now())
  assert.equal(restored.current.completedAt, null)
  assert.equal(restored.next, null)
  assert.equal(reminderCompletion(restored.current, zone, Date.now()).next, null)
  assert.equal(reminderCompletion(reminder(), zone, Date.now()).next, null, 'legacy reminders remain one-time')
  assert.equal(nextReminderDate(repeating('daily', '2026-11-21', 0), zone, Date.now()), null)
  assert.equal(nextReminderDate({ ...item, dueDate: null }, zone, Date.now()), null)
})

test('the worker notifies for the next occurrence and keeps completed history silent', async () => {
  const item = repeating('daily', '2026-11-21')
  const result = reminderCompletion(item, zone, Date.parse('2026-11-21T10:00:00-08:00'))
  const records = [result.current, result.next!]
  const states = new Map<string, ReminderState>()
  const notices: Outgoing[] = []
  const repo: CareRepo = {
    all: async <T>(collection: CareCollection) => (collection === 'reminders' ? records : [...states.values()]) as T[],
    put: async (_collection, values) => {
      for (const state of values as ReminderState[]) states.set(state.id, state)
    },
    kv: async () => null,
    setKv: async () => {},
  }
  const delivery = {
    send: async (notice: Outgoing) => {
      notices.push(notice)
    },
  }
  await runReminders(repo, delivery, defaultCareSettings(zone), Date.parse('2026-11-22T08:59:00-08:00'))
  assert.equal(notices.length, 0)
  await runReminders(repo, delivery, defaultCareSettings(zone), Date.parse('2026-11-22T09:00:00-08:00'))
  await runReminders(repo, delivery, defaultCareSettings(zone), Date.parse('2026-11-22T09:01:00-08:00'))
  assert.equal(notices.length, 1)
  assert.equal(notices[0].discord?.embeds[0].fields.find((f) => f.name === 'Repeats')?.value, 'Every day')
})

test('reminder dates reject rollover and malformed input', () => {
  for (const date of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-1-1', 'invalid'])
    assert.equal(validReminderDate(date), false)
  assert.equal(validReminderDate('2028-02-29'), true)
  assert.equal(reminderSlot(reminder({ dueDate: null })), null)
  assert.equal(reminderSlot(reminder({ dueTime: '25:00' })), null)
})

test('date-only reminders use 9 AM and timed reminders follow the selected timezone and DST', () => {
  assert.equal(reminderDueAt(reminder(), zone), Date.parse('2026-11-21T23:30:00Z'))
  assert.equal(reminderDueAt(reminder({ dueTime: null }), zone), Date.parse('2026-11-21T17:00:00Z'))
  assert.equal(
    reminderDueAt(reminder({ dueDate: '2026-03-08', dueTime: '09:00' }), zone),
    Date.parse('2026-03-08T16:00:00Z'),
  )
  assert.equal(
    reminderDueAt(reminder({ dueDate: '2026-11-01', dueTime: '09:00' }), zone),
    Date.parse('2026-11-01T17:00:00Z'),
  )
})

test('smart views include overdue reminders in Today and keep completed items separate', () => {
  const today = '2026-11-21'
  assert.equal(reminderInView(reminder({ dueDate: '2026-11-20' }), 'today', today), true)
  assert.equal(reminderInView(reminder(), 'today', today), true)
  assert.equal(reminderInView(reminder({ dueDate: '2026-11-22' }), 'today', today), false)
  assert.equal(reminderInView(reminder({ dueDate: null }), 'scheduled', today), false)
  assert.equal(reminderInView(reminder({ dueDate: null }), 'all', today), true)
  assert.equal(reminderInView(reminder({ flagged: true }), 'flagged', today), true)
  assert.equal(reminderInView(reminder({ flagged: false }), 'flagged', today), false)
  for (const view of ['today', 'scheduled', 'all', 'flagged'] as const)
    assert.equal(reminderInView(reminder({ flagged: true, completedAt: 1 }), view, today), false)
  assert.equal(reminderInView(reminder({ completedAt: 1 }), 'completed', today), true)
})

test('worker delivers overdue reminders once, suppresses completed items, and re-arms rescheduled items', async () => {
  let records = [
    reminder(),
    reminder({ id: 'overdue', dueDate: '2026-11-19' }),
    reminder({ id: 'complete', completedAt: 1 }),
    reminder({ id: 'future', dueDate: '2026-11-22' }),
    reminder({ id: 'anytime', dueDate: null }),
    reminder({ id: 'invalid', dueDate: '2026-02-31' }),
  ]
  const states = new Map<string, ReminderState>()
  const notices: Outgoing[] = []
  const repo: CareRepo = {
    all: async <T>(collection: CareCollection) => (collection === 'reminders' ? records : [...states.values()]) as T[],
    put: async (collection, values) => {
      assert.equal(collection, 'reminderstate', 'worker must not overwrite user records')
      for (const state of values as ReminderState[]) states.set(state.id, { ...state })
    },
    kv: async () => null,
    setKv: async () => {},
  }
  const delivery = {
    send: async (notice: Outgoing) => {
      notices.push(notice)
    },
  }
  const settings = { ...defaultCareSettings(zone), discordUserId: '683530527239962627' }
  await runReminders(repo, delivery, settings, Date.parse('2026-11-21T23:29:00Z'))
  assert.equal(notices.length, 1, 'only the overdue item is ready')
  await runReminders(repo, delivery, settings, Date.parse('2026-11-21T23:30:00Z'))
  assert.equal(notices.length, 2)
  assert.equal(notices[1].type, 'REMINDER')
  assert.equal(notices[1].foxos.appId, 'reminders')
  assert.equal(notices[1].discord?.content, '<@683530527239962627>')
  assert.equal(notices[1].discord?.embeds[0].description, 'Milk and bread')
  assert.match(notices[1].foxos.title, /Pick up groceries/)
  await runReminders({ ...repo }, delivery, settings, Date.parse('2026-11-21T23:31:00Z'))
  assert.equal(notices.length, 2, 'new worker instances reuse persistent deduplication')
  records = [reminder({ dueTime: '16:00' })]
  await runReminders(repo, delivery, settings, Date.parse('2026-11-22T00:00:00Z'))
  assert.equal(notices.length, 3, 'changed due time gets a new notification')
  records = [reminder({ dueTime: '16:00', completedAt: 100 })]
  await runReminders(repo, delivery, settings, Date.parse('2026-11-22T00:01:00Z'))
  records = [reminder({ dueTime: '16:00', completedAt: null })]
  await runReminders(repo, delivery, settings, Date.parse('2026-11-22T00:02:00Z'))
  assert.equal(notices.length, 3, 'completing and undoing does not repeat the same alert')
})
