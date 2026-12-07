import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { APP_IDS, MANAGED_APPS, accountCanUseApp, effectiveDisabledApps, validAppOverrides } from '../shared/apps'

test('account overrides win over defaults and removing overrides restores inheritance', () => {
  assert.deepEqual(effectiveDisabledApps('user', ['anime', 'sleep'], { anime: true, notes: false }), ['sleep', 'notes'])
  assert.deepEqual(effectiveDisabledApps('user', ['anime'], {}), ['anime'])
  assert.deepEqual(effectiveDisabledApps('user', [], { anime: false }), ['anime'])
  assert.deepEqual(effectiveDisabledApps('user', [], {}), [])
})

test('essential apps and superusers cannot be locked out', () => {
  assert.deepEqual(
    effectiveDisabledApps('superuser', MANAGED_APPS, Object.fromEntries(MANAGED_APPS.map((id) => [id, false]))),
    [],
  )
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: ['settings', 'properties', 'admin'] }, 'settings'), true)
  assert.equal(accountCanUseApp({ role: 'user' }, 'admin'), false)
  assert.equal(accountCanUseApp({ role: 'superuser' }, 'admin'), true)
  assert.equal(accountCanUseApp(null, 'notes'), true)
  assert.equal(accountCanUseApp(null, 'admin'), false)
  assert.equal(accountCanUseApp({ role: 'user', disabledApps: ['notes'] }, 'notes'), false)
  assert.equal(accountCanUseApp(null, 'missing-app'), false)
})

test('access input rejects unknown apps, protected apps, arrays, and non-boolean values', () => {
  for (const invalid of [
    null,
    [],
    'notes',
    { missing: true },
    { admin: true },
    { settings: false },
    { notes: 'false' },
    { notes: null },
    JSON.parse('{"__proto__":true}'),
  ]) {
    assert.equal(validAppOverrides(invalid), false)
  }
  assert.equal(validAppOverrides({}), true)
  assert.equal(validAppOverrides({ notes: false, anime: true }), true)
})

test('server and client app catalogs contain the same installed apps', () => {
  const source = readFileSync(new URL('../src/apps/index.ts', import.meta.url), 'utf8')
  const installed = [...source.matchAll(/\.\.\.APP_CATALOG\.(\w+)/g)].map((m) => m[1])
  assert.deepEqual(installed.sort(), [...APP_IDS].sort())
  assert.equal(new Set(installed).size, installed.length)
})
