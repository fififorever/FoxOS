import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatRoutineReminder, routineDue, runRoutineReminders, type ScheduledRoutine } from '../shared/routines.ts'
import { defaultCareSettings } from '../shared/care/models.ts'
import type { CareRepo, Outgoing } from '../shared/care/engine.ts'

const routine = (patch: Partial<ScheduledRoutine> = {}): ScheduledRoutine => ({
  id: 'shower',
  name: 'Shower',
  steps: [{ id: 'wash', text: 'Take a shower', enabled: true }],
  completedOn: null,
  completedSteps: [],
  schedule: { time: '07:30', days: [0, 1, 2, 3, 4, 5, 6], reminder: true, paused: false },
  ...patch,
})
const zone = 'America/Los_Angeles'
const at = (time: string) => Date.parse(`2026-11-21T${time}:00-08:00`)

test('daily reminders wait for the exact local time and catch up only today', () => {
  assert.equal(routineDue(routine(), zone, at('07:29')), null)
  assert.equal(routineDue(routine(), zone, at('07:30')), '2026-11-21')
  assert.equal(routineDue(routine(), zone, at('23:59')), '2026-11-21')
  assert.equal(routineDue(routine(), zone, Date.parse('2026-11-22T00:01:00-08:00')), null)
})

test('repeat days, pause, disabled reminders and legacy checklists are respected', () => {
  const base = routine().schedule!
  for (const schedule of [
    undefined,
    { ...base, paused: true },
    { ...base, reminder: false },
    { ...base, days: [1, 2, 3, 4, 5] },
    { ...base, days: [] },
    { ...base, time: '25:00' },
  ]) {
    assert.equal(routineDue(routine({ schedule }), zone, at('08:00')), null)
  }
})

test('completed enabled steps suppress reminders; old and partial progress do not', () => {
  assert.equal(routineDue(routine({ completedOn: '2026-11-21', completedSteps: ['wash'] }), zone, at('08:00')), null)
  assert.equal(
    routineDue(routine({ completedOn: '2026-11-20', completedSteps: ['wash'] }), zone, at('08:00')),
    '2026-11-21',
  )
  assert.equal(
    routineDue(routine({ completedOn: '2026-11-21', completedSteps: ['other'] }), zone, at('08:00')),
    '2026-11-21',
  )
  assert.equal(routineDue(routine({ steps: [] }), zone, at('08:00')), null)
  assert.equal(
    routineDue(routine({ steps: [{ id: 'wash', text: 'Take a shower', enabled: false }] }), zone, at('08:00')),
    null,
  )
})

test('schedule follows the chosen timezone across daylight saving transitions', () => {
  assert.equal(routineDue(routine(), zone, Date.parse('2026-11-01T14:30:00Z')), null)
  assert.equal(routineDue(routine(), zone, Date.parse('2026-11-01T15:30:00Z')), '2026-11-01')
  assert.equal(routineDue(routine(), zone, Date.parse('2026-03-08T14:30:00Z')), '2026-03-08')
})

test('worker persists deduplication across ticks and restarts, then re-arms next day', async () => {
  const kv = new Map<string, unknown>()
  let records = [routine(), routine({ id: 'teeth', name: 'Brush teeth' })]
  const repo: CareRepo = {
    all: async <T>() => records as T[],
    put: async () => {},
    kv: async <T>(key: string) => (kv.get(key) ?? null) as T | null,
    setKv: async (key, value) => {
      kv.set(key, value)
    },
  }
  const notices: Outgoing[] = []
  const delivery = {
    send: async (notice: Outgoing) => {
      notices.push(notice)
    },
  }
  const settings = defaultCareSettings(zone)
  await runRoutineReminders(repo, delivery, settings, at('07:29'))
  assert.equal(notices.length, 0)
  await runRoutineReminders(repo, delivery, settings, at('07:30'))
  await runRoutineReminders({ ...repo }, delivery, settings, at('08:00'))
  assert.equal(notices.length, 2)
  assert.equal(notices[0].type, 'ROUTINE_REMINDER')
  assert.equal(notices[0].foxos.appId, 'routines')
  assert.equal(notices[0].discord?.embeds.length, 1)
  records = [routine()]
  await runRoutineReminders(repo, delivery, settings, Date.parse('2026-11-22T07:30:00-08:00'))
  assert.equal(notices.length, 3)
})

test('Discord reminders mention only the configured recipient and include remaining steps', () => {
  const settings = { ...defaultCareSettings(zone), discordUserId: '683530527239962627' }
  const message = formatRoutineReminder(
    routine({
      completedOn: '2026-11-21',
      completedSteps: ['done'],
      steps: [
        { id: 'done', text: 'Already finished', enabled: true },
        { id: 'wash', text: 'Take a shower', enabled: true },
        { id: 'hidden', text: 'Disabled step', enabled: false },
      ],
    }),
    settings,
    at('07:30'),
  )
  assert.equal(message.content, '<@683530527239962627>')
  assert.deepEqual(message.allowed_mentions, { parse: [], users: ['683530527239962627'] })
  assert.equal(message.embeds[0].title, 'Time for Shower')
  assert.equal(message.embeds[0].fields.find((f) => f.name === 'Your checklist')?.value, '• Take a shower')
  assert.match(message.embeds[0].fields.at(-1)!.value, /1 of 2 steps complete/)
  assert.match(message.embeds[0].fields[0].value, /07:30 · America\/Los_Angeles/)
})

test('Discord payloads stay within embed limits and never fall back to broad mentions', () => {
  for (const discordUserId of ['', '@everyone', '123']) {
    const message = formatRoutineReminder(
      routine({
        name: 'x'.repeat(1000),
        steps: Array.from({ length: 50 }, (_, i) => ({ id: String(i), text: 'x'.repeat(2000), enabled: true })),
      }),
      { ...defaultCareSettings(zone), discordUserId },
      at('07:30'),
    )
    assert.equal(message.content, '')
    assert.deepEqual(message.allowed_mentions, { parse: [], users: [] })
    assert.ok(message.embeds[0].title.length <= 256)
    assert.ok(message.embeds[0].fields.every((f) => f.value.length <= 1024))
    assert.match(message.embeds[0].fields[2].value, /plus 45 more steps/)
  }
})
