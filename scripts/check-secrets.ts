/** Production diagnosis only: reads configuration and encrypted samples, never writes or runs jobs. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { parseEnv, promisify } from 'node:util'
import { execFile } from 'node:child_process'
import mysql from 'mysql2/promise'
import { inspectKey, inspectSealed, secretDefinitions } from '../server/secretDiagnostics.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const candidates: { source: string; raw: string }[] = []
const sources: { source: string; state: string; fingerprint: string | null; definitions?: number }[] = []
const notes: string[] = []
const candidateFingerprints = new Set<string>()
const inspectedFiles = new Set<string>()
function add(source: string, raw: string | undefined, definitions?: number) {
  const result = inspectKey(raw)
  sources.push({ source, ...result, ...(definitions !== undefined ? { definitions } : {}) })
  if (raw && result.fingerprint && !candidateFingerprints.has(result.fingerprint)) {
    candidates.push({ source, raw })
    candidateFingerprints.add(result.fingerprint)
  }
}
async function envFile(path: string, label: string) {
  try {
    const text = await readFile(path, 'utf8')
    const config = parseEnv(text)
    const definitions = secretDefinitions(text)
    add(label, config.WIDGET_SECRET_KEY, definitions.length)
    add(`${label}: previous key`, config.WIDGET_SECRET_KEY_PREVIOUS)
    if (!inspectedFiles.has(path) && definitions.length > 1) {
      notes.push(
        `${label}: multiple WIDGET_SECRET_KEY definitions; the last assignment is the effective file value. Testing every definition separately.`,
      )
      for (const definition of definitions)
        add(`${label}: WIDGET_SECRET_KEY at line ${definition.line}`, definition.raw)
    }
    inspectedFiles.add(path)
    return config
  } catch {
    notes.push(`${label}: file could not be read or parsed.`)
    return {}
  }
}

const file = await envFile(resolve(root, '.env'), 'project .env')
add('diagnostic process environment', process.env.WIDGET_SECRET_KEY)
add('diagnostic process environment: previous key', process.env.WIDGET_SECRET_KEY_PREVIOUS)
try {
  const result = await promisify(execFile)('pm2', ['jlist'], { timeout: 10000, maxBuffer: 20_000_000 })
  const apps = JSON.parse(result.stdout) as {
    name: string
    pm2_env?: {
      pm_cwd?: string
      node_args?: string | string[]
      WIDGET_SECRET_KEY?: string
      WIDGET_SECRET_KEY_PREVIOUS?: string
      env?: { WIDGET_SECRET_KEY?: string; WIDGET_SECRET_KEY_PREVIOUS?: string }
    }
  }[]
  for (const app of apps.filter((a) => ['foxos-api', 'foxos-backup'].includes(a.name))) {
    const env = app.pm2_env
    // This is PM2's launch environment, not a claim about an already running Node module.
    add(`${app.name}: PM2 launch environment`, env?.WIDGET_SECRET_KEY ?? env?.env?.WIDGET_SECRET_KEY)
    add(`${app.name}: PM2 previous key`, env?.WIDGET_SECRET_KEY_PREVIOUS ?? env?.env?.WIDGET_SECRET_KEY_PREVIOUS)
    const args = Array.isArray(env?.node_args) ? env.node_args.join(' ') : env?.node_args || ''
    const match = /--env-file(?:-if-exists)?=(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(args)
    if (env?.pm_cwd && match) {
      await envFile(resolve(env.pm_cwd, match[1] || match[2] || match[3]), `${app.name}: startup env file`)
    } else notes.push(`${app.name}: could not determine its startup env file from PM2.`)
  }
} catch {
  notes.push('PM2 launch environments could not be inspected. Run as the account that owns the FoxOS PM2 processes.')
}

const samples: {
  table: string
  checked: number
  truncated: boolean
  matches: { source: string; authenticated: number; malformed: number; notAuthenticated: number }[]
}[] = []
let databaseError: string | null = null
let connection: mysql.Connection | undefined
try {
  const uri = file.DATABASE_URL || process.env.DATABASE_URL
  if (!uri) throw new Error('missing database configuration')
  // Use the project's configured database, independently of any stale PM2 environment.
  connection = await mysql.createConnection({ uri, connectTimeout: 10000 })
  for (const [table, column, where] of [
    ['foxos_integrations', 'secrets', ''],
    ['foxos_anilist', 'token', ''],
    ['foxos_gitea', 'token', ''],
  ]) {
    try {
      const [rows] = await connection.query(
        `SELECT ${column} AS sealed FROM ${table} WHERE ${column} <> ''${where} LIMIT 101`,
      )
      const values = rows as { sealed: string }[]
      const checked = values.slice(0, 100)
      samples.push({
        table,
        checked: checked.length,
        truncated: values.length > 100,
        matches: candidates.map((candidate) => {
          const results = checked.map((row) => inspectSealed(candidate.raw, row.sealed))
          return {
            source: candidate.source,
            authenticated: results.filter((v) => v === 'authenticated').length,
            malformed: results.filter((v) => v === 'malformed').length,
            notAuthenticated: results.filter((v) => v === 'not-authenticated').length,
          }
        }),
      })
    } catch (error) {
      if ((error as { code?: string }).code === 'ER_NO_SUCH_TABLE') notes.push(`${table}: table not installed.`)
      else {
        databaseError =
          'A SELECT failed. Check database connectivity and SELECT permissions; no stored data was changed.'
        break
      }
    }
  }
} catch {
  databaseError =
    'Could not read the project database. Check DATABASE_URL and connectivity; no stored data was changed.'
} finally {
  await connection?.end()
}

console.log(
  JSON.stringify(
    {
      readOnly: true,
      sources,
      samples,
      databaseError,
      notes,
      interpretation: [
        'Different fingerprints mean different decoded encryption keys, even if the .env file was not edited.',
        'Node --env-file does not override an inherited PM2 environment value, including an empty value.',
        'PM2 launch environment values are not a live runtime fingerprint. Management > Health shows the API module fingerprint on updated builds.',
        'A candidate that authenticates stored samples is evidence of the key those records require.',
        'If no candidate authenticates samples, the original key may exist in another environment or the ciphertext may be damaged. This does not prove that .env changed.',
        'Do not regenerate a key or re-save unreadable credentials while investigating.',
      ],
    },
    null,
    2,
  ),
)
if (databaseError) process.exitCode = 1
