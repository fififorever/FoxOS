import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  APP_GROUPS,
  accountCanUseApp,
  appDestination,
  canonicalAppId,
  effectiveDisabledApps,
  resolveAppLaunch,
} from '../shared/apps'

test('existing record links retain their IDs, dates, and actions in the correct consolidated sections', () => {
  const input = { id: 'entry-7', date: '2026-12-03', new: '1', projectId: 'project-2' }
  assert.deepEqual(resolveAppLaunch('journal', input), {
    appId: 'notebook',
    params: { ...input, section: 'journal', subSection: undefined },
  })
  assert.deepEqual(
    input,
    { id: 'entry-7', date: '2026-12-03', new: '1', projectId: 'project-2' },
    'routing must not mutate persisted launch parameters',
  )
  assert.equal(resolveAppLaunch('notes', { noteId: 'note-3' }).params.noteId, 'note-3')
  assert.equal(resolveAppLaunch('projects', { id: 'project-2', view: 'graveyard' }).params.view, 'graveyard')
  assert.equal(resolveAppLaunch('capsules', { id: 'letter-4' }).params.section, 'letters')
  assert.equal(resolveAppLaunch('appointments', { id: 'visit-2' }).appId, 'planner')
})

test('nested navigation preserves widget and administration deep links without colliding with Settings sections', () => {
  assert.deepEqual(resolveAppLaunch('widgets', { section: 'integrations', id: 'widget-7' }), {
    appId: 'settings',
    params: { section: 'widgets', subSection: 'integrations', id: 'widget-7' },
  })
  assert.deepEqual(resolveAppLaunch('admin', { section: 'users', userId: 'account-2' }), {
    appId: 'settings',
    params: { section: 'administration', subSection: 'users', userId: 'account-2' },
  })
  assert.deepEqual(resolveAppLaunch('settings', { section: 'data' }), {
    appId: 'settings',
    params: { section: 'data' },
  })
})

test('file handlers retain paths and route to the matching Files view', () => {
  for (const [source, section] of [
    ['editor', 'editor'],
    ['viewer', 'preview'],
    ['properties', 'details'],
  ]) {
    const launch = resolveAppLaunch(source, { path: '/Documents/Important notes.txt' })
    assert.equal(launch.appId, 'files')
    assert.equal(launch.params.section, section)
    assert.equal(launch.params.path, '/Documents/Important notes.txt')
  }
  assert.equal(resolveAppLaunch('files', { path: '/Pictures' }).params.section, 'browse')
})

test('canonical launches have predictable defaults and saved consolidated routes stay stable', () => {
  assert.deepEqual(resolveAppLaunch('notebook'), { appId: 'notebook', params: { section: 'notes' } })
  const saved = { section: 'journal', id: 'entry-7', subSection: 'week' }
  assert.deepEqual(resolveAppLaunch('notebook', saved).params, saved)
  assert.equal(canonicalAppId('notes'), 'notebook')
  assert.equal(canonicalAppId('journal'), 'notebook')
  assert.equal(canonicalAppId('developer'), 'developer')
  assert.equal(appDestination('__proto__'), undefined)
})

test('consolidation cannot bypass a disabled section or a disabled parent app', () => {
  const onlyNotesDisabled = { role: 'user', disabledApps: ['notes'] }
  assert.equal(accountCanUseApp(onlyNotesDisabled, 'notebook'), true)
  assert.equal(accountCanUseApp(onlyNotesDisabled, 'notes'), false)
  assert.equal(accountCanUseApp(onlyNotesDisabled, 'journal'), true)
  const notebookDisabled = { role: 'user', disabledApps: ['notebook'] }
  for (const section of APP_GROUPS.notebook!) assert.equal(accountCanUseApp(notebookDisabled, section), false)
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: [...APP_GROUPS.notebook!] }, 'notebook'), false)
  assert.equal(
    accountCanUseApp(
      { role: 'superuser', disabledApps: effectiveDisabledApps('superuser', ['notebook', 'notes'], {}) },
      'notes',
    ),
    true,
  )
})

test('server-wide restrictions disable individual Health sections for every role', () => {
  for (const role of ['user', 'superuser']) {
    const disabledApps = effectiveDisabledApps(role, [], { workouts: true }, ['workouts'])
    const account = { role, disabledApps }
    assert.equal(accountCanUseApp(account, 'workouts'), false)
    assert.equal(accountCanUseApp(account, 'health'), true)
    assert.equal(accountCanUseApp(account, 'medications'), true)
  }
})

test('administration stays restricted and core Settings remain reachable after consolidation', () => {
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: [] }, 'settings'), true)
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: [] }, 'admin'), false)
  assert.equal(accountCanUseApp(null, 'admin'), false)
  assert.equal(accountCanUseApp({ role: 'superuser', disabledApps: ['admin'] }, 'admin'), true)
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: ['settings', 'monitor'] }, 'settings'), true)
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: ['settings', 'monitor'] }, 'monitor'), false)
})
