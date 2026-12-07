import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildLocalAnswer,
  localDateRange,
  localSearchTerms,
  recapAnswer,
  recapNarrative,
  type LocalContentData,
} from '../src/os/ai/localContent'
import type { Project } from '../src/os/personal/models'
import type { RecapFacts } from '../src/os/personal/stats'

const facts: RecapFacts = {
  from: '2026-11-23',
  to: '2026-11-29',
  created: { notes: 2, memories: 0, journal: 1, ideas: 0, projects: 0, devNotes: 0 },
  busyProjects: [{ id: 'fox', name: 'FoxOS', status: 'active', events: 3 }],
  untouchedProject: { id: 'paused', name: 'Old project', days: 40 },
  memoryThisWeek: null,
  journalDays: 1,
  tasksCompleted: 2,
}

const project = (id: string, patch: Partial<Project> = {}): LocalContentData['projects'][number] => ({
  id,
  name: id,
  description: '',
  status: 'active',
  tags: [],
  tasks: [],
  milestones: [],
  links: [],
  files: [],
  targetDate: null,
  activity: [],
  epitaph: null,
  created: 1,
  modified: 1,
  lastActivity: 1,
  ...patch,
})
const data = (patch: Partial<LocalContentData> = {}): LocalContentData => ({
  today: '2026-11-29',
  projects: [],
  ideas: [],
  memories: [],
  activity: [],
  weeklyRecap: () => facts,
  search: () => [],
  ...patch,
})

test('local dates resolve calendar weeks, leap months, rolling periods and historical years', () => {
  assert.deepEqual(localDateRange('last week', '2026-11-29'), { from: '2026-11-16', to: '2026-11-22' })
  assert.deepEqual(localDateRange('this week', '2026-11-29'), { from: '2026-11-23', to: '2026-11-29' })
  assert.deepEqual(localDateRange('last week', '2026-03-09'), { from: '2026-03-02', to: '2026-03-08' })
  assert.deepEqual(localDateRange('last month', '2024-03-03'), { from: '2024-02-01', to: '2024-02-29' })
  assert.deepEqual(localDateRange('last 30 days', '2026-01-03'), { from: '2025-12-05', to: '2026-01-03' })
  assert.deepEqual(localDateRange('in December', '2026-01-03'), { from: '2025-12-01', to: '2025-12-31' })
  assert.deepEqual(localDateRange('in February 2024', '2026-11-29'), { from: '2024-02-01', to: '2024-02-29' })
  assert.deepEqual(localDateRange('in 2025', '2026-11-29'), { from: '2025-01-01', to: '2025-12-31' })
  assert.deepEqual(localDateRange('on 2026-11-20', '2026-11-29'), { from: '2026-11-20', to: '2026-11-20' })
  for (const q of ['2026-02-30', '2026-11-29 to 2026-11-01', 'last 0 days', 'last 10000 days'])
    assert.equal(localDateRange(q, '2026-11-29'), null)
})

test('recap bullets and prose use the correct counts regardless of object key order', () => {
  const answer = recapAnswer(facts)
  assert.match(answer.text, /1 journal entry, 2 notes/)
  assert.doesNotMatch(answer.text, /0 memor|0 idea/)
  assert.deepEqual(answer.refs, [
    { kind: 'project', id: 'fox' },
    { kind: 'project', id: 'paused' },
  ])
  const story = recapNarrative(facts)
  assert.match(story, /completed 2 project tasks/)
  assert.match(story, /\*\*FoxOS\*\*/)
  assert.doesNotMatch(story, /productive|feeling|memory/)
  assert.match(
    recapNarrative({
      ...facts,
      created: { journal: 0, ideas: 0, memories: 0, notes: 0, projects: 0, devNotes: 0 },
      journalDays: 0,
      tasksCompleted: 0,
      busyProjects: [],
    }),
    /no new items were recorded/,
  )
})

test('typed recap requests match quick actions and historical recaps end on the requested week', () => {
  let end = ''
  const source = data({
    weeklyRecap: (day) => {
      end = day
      return facts
    },
  })
  assert.deepEqual(buildLocalAnswer('Weekly recap', source), recapAnswer(facts))
  buildLocalAnswer('Recap last week', source)
  assert.equal(end, '2026-11-22')
  assert.match(buildLocalAnswer('Recap 2026-02-30', source).text, /valid date range/)
  assert.match(buildLocalAnswer('Recent ideas from last 0 days', source).text, /valid date range/)
})

test('activity answers include only events in the requested local calendar range', () => {
  const activity: LocalContentData['activity'] = [
    {
      kind: 'note',
      id: 'old',
      title: 'Old note',
      at: new Date(2026, 10, 15, 23, 59).getTime(),
      action: 'created',
      projectId: null,
    },
    {
      kind: 'note',
      id: 'match',
      title: 'Matched note',
      at: new Date(2026, 10, 22, 23, 59).getTime(),
      action: 'edited',
      projectId: null,
    },
    {
      kind: 'note',
      id: 'new',
      title: 'New note',
      at: new Date(2026, 10, 23, 0, 0).getTime(),
      action: 'created',
      projectId: null,
    },
  ]
  const answer = buildLocalAnswer('What was I working on last week?', data({ activity }))
  assert.match(answer.text, /1 recorded event across 1 day/)
  assert.match(answer.text, /Matched note/)
  assert.deepEqual(answer.refs, [{ kind: 'note', id: 'match' }])
  assert.match(
    buildLocalAnswer('What happened in September?', data({ activity })).text,
    /No activity was recorded.*2026-09-01 to 2026-09-30/,
  )
})

test('quiet projects exclude closed work and project summaries show saved tasks', () => {
  const source = data({
    projects: [
      project('closed', { status: 'completed' }),
      project('FoxOS', {
        description: 'My desktop',
        tasks: [{ id: 'task', text: 'Build fallback', done: false, created: 1, completedAt: null }],
      }),
      project('planning', { status: 'planning' }),
    ],
  })
  const quiet = buildLocalAnswer("What haven't I touched?", source)
  assert.deepEqual(
    quiet.refs.map((r) => r.id),
    ['FoxOS', 'planning'],
  )
  const summary = buildLocalAnswer('Summarize project FoxOS', source)
  assert.match(summary.text, /My desktop/)
  assert.match(summary.text, /Build fallback/)
  assert.deepEqual(summary.refs, [{ kind: 'project', id: 'FoxOS' }])
  assert.deepEqual(
    buildLocalAnswer('Show my completed projects', source).refs.map((r) => r.id),
    ['closed'],
  )
  assert.deepEqual(
    buildLocalAnswer('Summarize my projects', source).refs.map((r) => r.id),
    ['closed', 'FoxOS', 'planning'],
  )
})

test('search extracts topics, preserves quoted phrases, respects record types and avoids empty broad searches', () => {
  const calls: unknown[] = []
  const source = data({
    search: (query, groups) => {
      calls.push([query, groups])
      return [{ title: 'Prisma setup', excerpt: 'Use the schema', ref: { kind: 'note', id: 'n' } }]
    },
  })
  const answer = buildLocalAnswer('Find my notes about Prisma', source)
  assert.deepEqual(calls, [['prisma', ['Notes']]])
  assert.match(answer.text, /Use the schema/)
  assert.deepEqual(answer.refs, [{ kind: 'note', id: 'n' }])
  assert.equal(localSearchTerms('What have I written about FoxOS?'), 'foxos')
  assert.equal(localSearchTerms('Find "Prisma migration"'), 'Prisma migration')
  buildLocalAnswer('What can you do?', source)
  buildLocalAnswer('tell me anything', source)
  assert.equal(calls.length, 1)
  buildLocalAnswer('Find my notes about a recap', source)
  assert.deepEqual(calls.at(-1), ['recap', ['Notes']])
  buildLocalAnswer('Show my notes', source)
  assert.deepEqual(calls.at(-1), ['', ['Notes']])
})

test('recent ideas exclude older and future records, and on-this-day memories use earlier years only', () => {
  const idea = (id: string, day: number): LocalContentData['ideas'][number] => ({
    id,
    title: id,
    body: 'A saved idea',
    tags: [],
    status: 'inbox',
    archived: false,
    projectId: null,
    revisits: 0,
    lastVisited: 0,
    created: new Date(2026, 10, day, 12).getTime(),
    modified: 1,
  })
  const memory = (id: string, date: string): LocalContentData['memories'][number] => ({
    id,
    title: id,
    date,
    description: '',
    tags: [],
    images: [],
    people: [],
    projectIds: [],
    journalIds: [],
    location: '',
    importance: 1,
    created: 1,
    modified: 1,
  })
  const source = data({
    ideas: [idea('old', 15), idea('start', 16), idea('today', 29), idea('future', 30)],
    memories: [
      memory('past', '2025-11-29'),
      memory('today', '2026-11-29'),
      memory('future', '2027-11-29'),
      memory('other', '2025-11-28'),
    ],
  })
  assert.deepEqual(
    buildLocalAnswer('Recent ideas', source).refs.map((r) => r.id),
    ['today', 'start'],
  )
  assert.deepEqual(buildLocalAnswer('On this day', source).refs, [{ kind: 'memory', id: 'past' }])
})
