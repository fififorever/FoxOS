import assert from 'node:assert/strict'
import { constants } from 'node:fs'
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { test, type TestContext } from 'node:test'
import { parseEnv } from 'node:util'
import { deploymentConfig, execute, runProcess, setup } from '../tools/cli.mjs'

async function fixture(t: TestContext) {
  const temporary = resolve(await mkdtemp(join(tmpdir(), 'foxos-setup-test-')))
  const root = join(temporary, 'checkout with spaces')
  await mkdir(root)
  await copyFile(new URL('../.env.example', import.meta.url), join(root, '.env.example'))
  await writeFile(join(root, 'compose.yaml'), 'services: {}\n')
  t.after(async () => {
    if (!temporary.startsWith(resolve(tmpdir()) + sep + 'foxos-setup-test-')) throw new Error('Unsafe fixture cleanup')
    await rm(temporary, { recursive: true, force: true })
  })
  return root
}

test('fresh setup generates distinct credentials and a matching source connection without printing secrets', async (t) => {
  const root = await fixture(t)
  const messages: string[] = []
  assert.equal(await setup(root, (message: string) => messages.push(message)), true)
  const contents = await readFile(join(root, '.env'), 'utf8')
  const config = parseEnv(contents)
  assert.match(config.MARIADB_PASSWORD, /^[0-9a-f]{48}$/)
  assert.match(config.MARIADB_ROOT_PASSWORD, /^[0-9a-f]{48}$/)
  assert.notEqual(config.MARIADB_PASSWORD, config.MARIADB_ROOT_PASSWORD)
  assert.equal(Buffer.from(config.WIDGET_SECRET_KEY, 'base64').length, 32)
  const url = new URL(config.DATABASE_URL)
  assert.equal(url.password, config.MARIADB_PASSWORD)
  assert.equal(url.username, config.MARIADB_USER)
  assert.equal(url.pathname, `/${config.MARIADB_DATABASE}`)
  for (const secret of [config.MARIADB_PASSWORD, config.MARIADB_ROOT_PASSWORD, config.WIDGET_SECRET_KEY]) {
    assert.ok(!messages.join('\n').includes(secret))
  }
  assert.equal((await deploymentConfig(root, {})).FOXOS_PORT, '3000')
  assert.equal(await setup(root, () => undefined), false)
  assert.equal(await readFile(join(root, '.env'), 'utf8'), contents)
})

test('setup preserves an existing configuration even when it is incomplete', async (t) => {
  const root = await fixture(t)
  const previous =
    '# Existing instance\r\nDATABASE_URL=mysql://custom:keep@db/workspace\r\nWIDGET_SECRET_KEY=old-key\r\n'
  await writeFile(join(root, '.env'), previous)
  assert.equal(await setup(root, () => undefined), false)
  assert.equal(await readFile(join(root, '.env'), 'utf8'), previous)
  await assert.rejects(deploymentConfig(root, {}), /MARIADB_PASSWORD/)
})

test('deployment help and invalid arguments never contact Docker or write configuration', async (t) => {
  const root = await fixture(t)
  const messages: string[] = []
  const run = async () => {
    throw new Error('Must not execute a process')
  }
  await execute('deploy', ['--help'], { root, run, log: (message: string) => messages.push(message) })
  assert.ok(messages[0].includes('npm run setup'))
  await assert.rejects(execute('erase', [], { root, run }), /Unknown command/)
  await assert.rejects(execute('deploy', ['unexpected'], { root, run }), /Unexpected arguments/)
  await assert.rejects(readFile(join(root, '.env')), { code: 'ENOENT' })
})

test('backup completes only after the dump and configuration are saved, and never overwrites an existing backup', async (t) => {
  const root = await fixture(t)
  await setup(root, () => undefined)
  const contents = await readFile(join(root, '.env'), 'utf8')
  const sql = "-- UTF-8 backup\nINSERT INTO notes VALUES ('café 🦊');\n"
  const run = async (_program: string, _args: string[], options: { output?: string }) => {
    if (options.output) await writeFile(options.output, sql, { flag: 'wx' })
    return 'ready'
  }
  await execute('backup', ['backups/recovery'], { root, run, log: () => undefined })
  const directory = join(root, 'backups/recovery')
  assert.equal(await readFile(join(directory, 'database.sql'), 'utf8'), sql)
  assert.equal(await readFile(join(directory, '.env'), 'utf8'), contents)
  assert.equal(await readFile(join(directory, 'compose.yaml'), 'utf8'), 'services: {}\n')
  assert.equal(JSON.parse(await readFile(join(directory, 'backup.json'), 'utf8')).format, 'foxos')
  await assert.rejects(execute('backup', ['backups/recovery'], { root, run }), { code: 'EEXIST' })
  assert.equal(await readFile(join(directory, 'database.sql'), 'utf8'), sql)
  const empty = async (_program: string, _args: string[], options: { output?: string }) => {
    if (options.output) await writeFile(options.output, '')
    return 'ready'
  }
  await assert.rejects(execute('backup', ['backups/empty'], { root, run: empty }), /dump was empty/)
  await assert.rejects(readFile(join(root, 'backups/empty/backup.json')), { code: 'ENOENT' })
})

test('process output preserves binary UTF-8 bytes and refuses existing output files', async (t) => {
  const root = await fixture(t)
  const output = join(root, 'database.sql')
  const data = Buffer.from("SELECT 'café 🦊';\n")
  const source = `process.stdout.write(Buffer.from(${JSON.stringify(data.toString('base64'))}, 'base64'))`
  await runProcess(process.execPath, ['-e', source], { cwd: root, output })
  assert.deepEqual(await readFile(output), data)
  await assert.rejects(runProcess(process.execPath, ['-e', source], { cwd: root, output }), { code: 'EEXIST' })
  await copyFile(output, join(root, 'unchanged.sql'), constants.COPYFILE_EXCL)
})
