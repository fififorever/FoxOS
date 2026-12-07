import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, openSync } from 'node:fs'
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const REQUIRED = ['MARIADB_PASSWORD', 'MARIADB_ROOT_PASSWORD']
const HELP = `FoxOS commands

  npm run setup                 Create .env with generated credentials
  npm run deploy                Build and start the Docker deployment
  npm run status                Show service health and published ports
  npm run logs                  Follow the service logs
  npm run restart               Restart the application
  npm run stop                  Stop services and retain their data
  npm run backup -- [directory]  Save the database and deployment configuration

Development: npm ci, npm run dev, npm run check
Production from source: npm run build, npm start
`

/** Create credentials once; subsequent setup runs preserve the existing file byte for byte. */
export async function setup(root = ROOT, log = console.log) {
  const destination = join(root, '.env')
  try {
    await stat(destination)
    log('Using the existing .env. Your settings and credentials have been preserved.')
    return false
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const password = randomBytes(24).toString('hex')
  const values = {
    DATABASE_URL: `mysql://foxos:${password}@127.0.0.1:3306/foxos`,
    MARIADB_PASSWORD: password,
    MARIADB_ROOT_PASSWORD: randomBytes(24).toString('hex'),
    WIDGET_SECRET_KEY: randomBytes(32).toString('base64'),
  }
  const template = await readFile(join(root, '.env.example'), 'utf8')
  const content = template.replace(/^([A-Z][A-Z0-9_]*)=(.*)$/gm, (line, key) =>
    Object.hasOwn(values, key) ? `${key}=${values[key]}` : line,
  )
  await writeFile(destination, content, { flag: 'wx', mode: 0o600 })
  log('Created .env with generated database credentials and an integration encryption key.')
  log('Run npm run deploy, then open http://localhost:3000.')
  return true
}

/** Use argument arrays on every platform; credentials are never interpolated into host shell commands. */
export function runProcess(program, args, { cwd = ROOT, capture = false, output } = {}) {
  return new Promise((resolveRun, reject) => {
    let descriptor
    try {
      if (output) descriptor = openSync(output, 'wx', 0o600)
    } catch (error) {
      reject(error)
      return
    }
    const child = spawn(program, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', descriptor ?? (capture ? 'pipe' : 'inherit'), capture ? 'pipe' : 'inherit'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr?.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-4000)
    })
    const closeOutput = () => {
      if (descriptor !== undefined) {
        closeSync(descriptor)
        descriptor = undefined
      }
    }
    child.once('error', (error) => {
      closeOutput()
      reject(error)
    })
    child.once('close', (code, signal) => {
      closeOutput()
      if (code === 0) resolveRun(stdout.trim())
      else reject(new Error(stderr.trim() || `${program} exited ${signal ? `with ${signal}` : `with code ${code}`}.`))
    })
  })
}

export async function deploymentConfig(root = ROOT, environment = process.env, { validate = true } = {}) {
  let contents
  try {
    contents = await readFile(join(root, '.env'), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Configuration is missing. Run npm run setup first.')
    throw error
  }
  const config = { ...parseEnv(contents), ...environment }
  if (validate) {
    const missing = REQUIRED.filter((key) => !config[key]?.trim())
    if (missing.length)
      throw new Error(`Set ${missing.join(', ')} in .env before deploying. Existing credentials were not changed.`)
    if (config.WIDGET_SECRET_KEY && Buffer.from(config.WIDGET_SECRET_KEY, 'base64').length !== 32)
      throw new Error('WIDGET_SECRET_KEY must be 32 bytes encoded as base64.')
  }
  return config
}

export async function execute(command, args = [], { root = ROOT, run = runProcess, log = console.log } = {}) {
  if (args.includes('--help') || command === 'help' || !command) {
    log(HELP)
    return
  }
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('FoxOS requires Node.js 24 or newer.')
  if (command === 'setup') {
    if (args.length) throw new Error('Setup takes no arguments. It preserves an existing .env.')
    return setup(root, log)
  }
  const actions = {
    deploy: ['up', '--detach', '--build', '--wait', '--wait-timeout', '180'],
    status: ['ps'],
    logs: ['logs', '--follow', '--tail', '100'],
    restart: ['restart', 'foxos'],
    stop: ['stop'],
  }
  if (!Object.hasOwn(actions, command) && command !== 'backup') throw new Error(`Unknown command: ${command}.\n${HELP}`)
  if (args.length > (command === 'backup' ? 1 : 0))
    throw new Error(`Unexpected arguments for ${command}. Run npm run ${command} -- --help.`)
  const config = await deploymentConfig(root, process.env, { validate: command === 'deploy' })
  try {
    await run('docker', ['compose', 'version', '--short'], { cwd: root, capture: true })
    await run('docker', ['info', '--format', '{{.ServerVersion}}'], { cwd: root, capture: true })
  } catch (error) {
    throw new Error(
      `Docker with Compose v2 must be installed and running.\n${error.code === 'ENOENT' ? 'The docker command was not found.' : error.message}`,
    )
  }
  const compose = (parameters, options = {}) =>
    run('docker', ['compose', '--project-directory', root, '--env-file', join(root, '.env'), ...parameters], {
      cwd: root,
      ...options,
    })
  if (command !== 'backup') {
    await compose(actions[command])
    if (command === 'deploy')
      log(
        `FoxOS is ready at http://${config.FOXOS_BIND_ADDRESS === '0.0.0.0' ? 'localhost' : config.FOXOS_BIND_ADDRESS || 'localhost'}:${config.FOXOS_PORT || '3000'}`,
      )
    return
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const directory = resolve(root, args[0] || join('backups', `foxos-${timestamp}`))
  // A backup always gets a new directory; never overwrite an earlier recovery point.
  await mkdir(dirname(directory), { recursive: true })
  await mkdir(directory, { mode: 0o700 })
  const partial = join(directory, 'database.sql.partial')
  const dump =
    'export MYSQL_PWD="$MARIADB_ROOT_PASSWORD"; exec mariadb-dump --user=root --single-transaction --quick --hex-blob --routines --triggers "$MARIADB_DATABASE"'
  await compose(['exec', '-T', 'db', 'sh', '-c', dump], { output: partial })
  if (!(await stat(partial)).size) throw new Error('The database dump was empty. The backup is incomplete.')
  await copyFile(join(root, '.env'), join(directory, '.env'))
  await copyFile(join(root, 'compose.yaml'), join(directory, 'compose.yaml'))
  await rename(partial, join(directory, 'database.sql'))
  await writeFile(
    join(directory, 'backup.json'),
    JSON.stringify({ format: 'foxos', version: 1, createdAt: new Date().toISOString() }, null, 2) + '\n',
    { mode: 0o600 },
  )
  log(`Backup saved to ${directory}. Keep this directory private: it includes your configuration and encryption key.`)
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  execute(process.argv[2], process.argv.slice(3)).catch((error) => {
    console.error(`FoxOS: ${error.message}`)
    process.exitCode = 1
  })
}
