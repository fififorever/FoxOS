import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCipheriv, randomBytes } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inspectKey, inspectSealed, secretDefinitions } from '../server/secretDiagnostics'

const key = Buffer.alloc(32, 6)
process.env.WIDGET_SECRET_KEY = key.toString('base64')
delete process.env.WIDGET_SECRET_KEY_PREVIOUS
const { seal, open, secretKeyFingerprint, SecretDecryptionError } = await import('../server/secrets')

function legacyEnvelope(value: Record<string, string>, encryptionKey = key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(
    '.',
  )
}

test('existing v1 credentials remain readable and diagnostic results never contain plaintext', () => {
  const credentials = { RESTIC_PASSWORD: 'fixture-only-backup-password' }
  const envelope = legacyEnvelope(credentials)
  assert.deepEqual(open(envelope), credentials)
  assert.deepEqual(open(seal(credentials)), credentials)
  assert.deepEqual(open(''), {})
  assert.equal(inspectSealed(key.toString('base64'), envelope), 'authenticated')
  assert.equal(inspectSealed(Buffer.alloc(32, 8).toString('base64'), envelope), 'not-authenticated')
  assert.equal(inspectSealed(key.toString('base64'), envelope.slice(0, -4)), 'not-authenticated')
  assert.equal(inspectSealed(key.toString('base64'), 'v1.bad.invalid.data'), 'malformed')
  assert.equal(inspectKey(key.toString('base64')).fingerprint, secretKeyFingerprint())
  const output = JSON.stringify(inspectKey(key.toString('base64')))
  assert.ok(!output.includes(key.toString('base64')))
  assert.ok(!output.includes(credentials.RESTIC_PASSWORD))
})

test('authentication failures produce an actionable conflict without leaking stored credentials', () => {
  for (const value of [legacyEnvelope({ token: 'fixture-only-token' }, Buffer.alloc(32, 8)), 'v1.bad.invalid.data']) {
    assert.throws(
      () => open(value),
      (error: unknown) => {
        assert.ok(error instanceof SecretDecryptionError)
        assert.equal(error.status, 409)
        assert.match(error.message, /secrets:check/)
        assert.ok(!error.message.includes(value))
        assert.ok(!error.message.includes('fixture-only-token'))
        return true
      },
    )
  }
})

test('inherited process environment can override an unchanged env file and fail decryption', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'foxos-secret-precedence-'))
  const file = join(dir, '.env')
  const originalKey = key.toString('base64')
  const inheritedKey = Buffer.alloc(32, 8).toString('base64')
  try {
    await writeFile(file, `WIDGET_SECRET_KEY=${originalKey}\n`, { mode: 0o600 })
    const moduleUrl = new URL('../server/secrets.ts', import.meta.url).href
    const envelope = legacyEnvelope({ token: 'fixture-only-token' })
    const script = `const {open, secretKeyFingerprint} = await import(${JSON.stringify(moduleUrl)}); let status; try {open(${JSON.stringify(envelope)}); status=200} catch(e) {status=e.status} console.log(JSON.stringify({fingerprint:secretKeyFingerprint(), status}))`
    const result = await promisify(execFile)(
      process.execPath,
      ['--import', 'tsx', '--env-file=' + file, '--input-type=module', '-e', script],
      { env: { ...process.env, WIDGET_SECRET_KEY: inheritedKey } },
    )
    const report = JSON.parse(result.stdout) as { fingerprint: string; status: number }
    assert.equal(report.status, 409)
    assert.equal(report.fingerprint, inspectKey(inheritedKey).fingerprint)
    assert.notEqual(report.fingerprint, inspectKey(originalKey).fingerprint)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('diagnosis tests overridden definitions independently and ignores assignments inside quoted values', () => {
  const old = key.toString('base64'),
    current = Buffer.alloc(32, 8).toString('base64')
  const text = `# WIDGET_SECRET_KEY=comment\nWIDGET_SECRET_KEY="${old}" # original\nOTHER="multiline\nWIDGET_SECRET_KEY=not-a-definition\n"\nexport WIDGET_SECRET_KEY='${current}'\n`
  const definitions = secretDefinitions(text)
  assert.deepEqual(definitions, [
    { line: 2, raw: old },
    { line: 6, raw: current },
  ])
  const envelope = legacyEnvelope({ token: 'fixture-old-token' })
  assert.equal(inspectSealed(definitions[0].raw, envelope), 'authenticated')
  assert.equal(inspectSealed(definitions[1].raw, envelope), 'not-authenticated')
})

test('an explicit previous key reads old records while new writes keep using the current key', async () => {
  const old = key.toString('base64'),
    current = Buffer.alloc(32, 8).toString('base64')
  const moduleUrl = new URL('../server/secrets.ts', import.meta.url).href
  const oldEnvelope = legacyEnvelope({ token: 'fixture-old-token' })
  const currentEnvelope = legacyEnvelope({ token: 'fixture-current-token' }, Buffer.alloc(32, 8))
  const script = `const {open,seal} = await import(${JSON.stringify(moduleUrl)}); console.log(JSON.stringify({old:open(${JSON.stringify(oldEnvelope)}).token==='fixture-old-token', current:open(${JSON.stringify(currentEnvelope)}).token==='fixture-current-token', sealed:seal({token:'fixture-new-token'})}))`
  const result = await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
    env: { ...process.env, WIDGET_SECRET_KEY: current, WIDGET_SECRET_KEY_PREVIOUS: old },
  })
  const report = JSON.parse(result.stdout) as { old: boolean; current: boolean; sealed: string }
  assert.equal(report.old, true)
  assert.equal(report.current, true)
  assert.equal(inspectSealed(current, report.sealed), 'authenticated')
  assert.equal(inspectSealed(old, report.sealed), 'not-authenticated')
  assert.equal(inspectSealed(current, oldEnvelope), 'not-authenticated', 'reading old ciphertext does not rewrite it')
})
