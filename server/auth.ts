import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { PASSWORD_MAX_LENGTH, validateNewCredentials, type AuthStatus, type PublicUser } from '../shared/auth.ts'
import * as db from './db.ts'
import { disabledApps } from './appAccess.ts'
import { ids } from './idGenerator.ts'
import { notifyServer } from './serverNotifications.ts'

const COOKIE = 'foxos_session'
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
/** Sessions are extended on use, at most this often, to avoid a write per request. */
const SESSION_REFRESH_MS = 24 * 60 * 60 * 1000
const SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 }

/**
 * Once the first account exists, more accounts can only be created when allowed: by the
 * Management app's switch (stored in the database), or else the ALLOW_SIGNUP env var.
 */
let signupSetting: boolean | null = null
export const signupFromEnv = () => process.env.ALLOW_SIGNUP === 'true'
export const signupAllowed = () => signupSetting ?? signupFromEnv()
export const signupSource = (): 'app' | 'env' => (signupSetting === null ? 'env' : 'app')

export async function loadSignupSetting() {
  const value = await db.getServerSetting('allowSignup')
  signupSetting = value === null ? null : value === 'true'
}

export async function setSignupSetting(value: boolean | null) {
  await db.setServerSetting('allowSignup', value === null ? null : String(value))
  signupSetting = value
}

// ---- passwords ---------------------------------------------------------------

function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCallback(password, salt, keyLength, options, (err, key) => (err ? reject(err) : resolve(key))),
  )
}

/** Format: scrypt$N$r$p$salt$hash (base64url), so parameters can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scrypt(password, salt, SCRYPT.keyLength, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p })
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join('$')
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt') return false
  const expected = Buffer.from(hash, 'base64url')
  const key = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  })
  return timingSafeEqual(key, expected)
}

/** Verified against when the username doesn't exist, so response time doesn't reveal which usernames are taken. */
const dummyHash = hashPassword(randomBytes(16).toString('hex'))

// ---- sessions ----------------------------------------------------------------

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

function setSessionCookie(req: Request, res: Response, token: string, maxAgeMs: number) {
  const secure = process.env.COOKIE_SECURE === 'true' || req.secure
  const attributes = [
    `${COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
  ]
  if (secure) attributes.push('Secure')
  res.setHeader('Set-Cookie', attributes.join('; '))
}

async function startSession(req: Request, res: Response, userId: string) {
  const token = randomBytes(32).toString('base64url')
  await db.insertSession(sha256(token), userId, Date.now() + SESSION_TTL_MS, req.get('user-agent') ?? '')
  setSessionCookie(req, res, token, SESSION_TTL_MS)
}

type Authenticated = { user: db.UserRow; tokenHash: string }

const LAST_SEEN_EVERY_MS = 5 * 60_000
const lastSeenWritten = new Map<string, number>()

async function authenticate(req: Request, res: Response): Promise<Authenticated | null> {
  const token = readCookie(req, COOKIE)
  if (!token) return null
  const tokenHash = sha256(token)
  const session = await db.findSession(tokenHash)
  if (!session) return null
  const user = await db.findUserById(session.user_id)
  // A disabled account's existing sessions stop working at once, not when they expire.
  if (!user || user.disabled_at) return null
  if (
    session.last_seen_at === null ||
    (session.last_seen_at != null && Date.now() - Number(session.last_seen_at) > LAST_SEEN_EVERY_MS)
  ) {
    void db.touchSession(tokenHash).catch(() => undefined)
  }
  if (Date.now() - (lastSeenWritten.get(user.id) ?? 0) > LAST_SEEN_EVERY_MS) {
    lastSeenWritten.set(user.id, Date.now())
    void db.updateUser(user.id, { last_seen_at: Date.now() }).catch(() => undefined)
  }
  // Sliding expiry: keep active users signed in.
  if (session.expires_at - Date.now() < SESSION_TTL_MS - SESSION_REFRESH_MS) {
    await db.extendSession(tokenHash, Date.now() + SESSION_TTL_MS)
    setSessionCookie(req, res, token, SESSION_TTL_MS)
  }
  return { user, tokenHash }
}

export const toPublic = (user: db.UserRow): PublicUser => ({
  id: user.id,
  username: user.username,
  createdAt: Number(user.created_at),
  role: user.role === 'superuser' ? 'superuser' : 'user',
  mustChangePassword: Boolean(user.must_change_password),
  disabledApps: disabledApps(user),
})

export const isSuperuser = (user: Pick<db.UserRow, 'role' | 'disabled_at'> | null | undefined) =>
  user?.role === 'superuser' && !user.disabled_at

/** For the Management app: a signed-in, enabled superuser. Use after requireAuth. */
export function requireSuperuser(_req: Request, res: Response, next: NextFunction) {
  if (!isSuperuser((res.locals.auth as Authenticated | undefined)?.user))
    return void res.status(403).json({ error: 'Only superusers can do that.' })
  next()
}

export const currentUser = (res: Response) => (res.locals.auth as Authenticated).user

/** Rejects requests without a valid session. The user is available as res.locals.auth afterwards. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = await authenticate(req, res)
  if (!auth) {
    res.status(401).json({ error: 'Not signed in' })
    return
  }
  res.locals.auth = auth
  if (auth.user.must_change_password && req.originalUrl.split('?')[0] !== '/api/auth/password') {
    res.status(403).json({ error: 'Choose a new password before continuing.' })
    return
  }
  next()
}

export const currentUserId = (res: Response) => (res.locals.auth as Authenticated).user.id
export const currentSessionHash = (res: Response) => (res.locals.auth as Authenticated).tokenHash

/**
 * State-changing requests must come from FoxOS itself. SameSite=Strict already keeps the cookie off
 * cross-site requests; this also rejects any request whose Origin doesn't match the host.
 */
export function sameOriginOnly(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin
  if (req.method !== 'GET' && req.method !== 'HEAD' && origin) {
    let originHost: string | null = null
    try {
      originHost = new URL(origin).host
    } catch {
      // fall through to rejection
    }
    if (originHost !== req.headers.host) {
      res.status(403).json({ error: 'Cross-origin request rejected' })
      return
    }
  }
  next()
}

// ---- brute-force protection --------------------------------------------------

const failures = new Map<string, { count: number; lockedUntil: number; last: number }>()

function lockoutRemaining(key: string): number {
  return Math.max(0, (failures.get(key)?.lockedUntil ?? 0) - Date.now())
}

function recordFailure(key: string) {
  const entry = failures.get(key) ?? { count: 0, lockedUntil: 0, last: 0 }
  entry.count++
  entry.last = Date.now()
  // After 5 failures, lock for 30s, doubling each further failure (max 15 min).
  if (entry.count >= 5) entry.lockedUntil = Date.now() + Math.min(30_000 * 2 ** (entry.count - 5), 15 * 60_000)
  failures.set(key, entry)
}

// ---- routes ------------------------------------------------------------------

type Credentials = { username: string; password: string }

function readCredentials(body: unknown): Credentials | null {
  const { username, password } = (body ?? {}) as Record<string, unknown>
  if (typeof username !== 'string' || typeof password !== 'string') return null
  return { username: username.trim().toLowerCase(), password }
}

export const authRouter = Router()

authRouter.get('/status', async (req, res) => {
  const [auth, users] = await Promise.all([authenticate(req, res), db.countUsers()])
  const status: AuthStatus = {
    setupRequired: users === 0,
    signupAllowed: users === 0 || signupAllowed(),
    user: auth ? toPublic(auth.user) : null,
  }
  res.set('Cache-Control', 'no-store').json(status)
})

authRouter.post('/register', async (req, res) => {
  const credentials = readCredentials(req.body)
  if (!credentials) return void res.status(400).json({ error: 'Username and password are required.' })
  const invalid = validateNewCredentials(credentials.username, credentials.password)
  if (invalid) return void res.status(400).json({ error: invalid })

  const firstUser = (await db.countUsers()) === 0
  if (!firstUser && !signupAllowed())
    return void res.status(403).json({ error: 'Creating new accounts is disabled on this FoxOS server.' })
  if (await db.findUserByName(credentials.username))
    return void res.status(409).json({ error: 'That username is taken.' })

  // The first account runs the server: it is a superuser from the start.
  const row = {
    id: await ids.generate(),
    username: credentials.username,
    password_hash: await hashPassword(credentials.password),
    created_at: Date.now(),
    role: firstUser ? ('superuser' as const) : ('user' as const),
    must_change_password: 0,
  }
  try {
    await db.insertUser(row)
    notifyServer(row, 'user.signed_up')
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY')
      return void res.status(409).json({ error: 'That username is taken.' })
    throw error
  }
  // The first account inherits anything stored before accounts were introduced.
  if (firstUser) await db.claimUnownedData(row.id)
  await startSession(req, res, row.id)
  res.status(201).json(toPublic((await db.findUserById(row.id))!))
})

authRouter.post('/login', async (req, res) => {
  const credentials = readCredentials(req.body)
  if (!credentials || credentials.password.length > PASSWORD_MAX_LENGTH)
    return void res.status(400).json({ error: 'Username and password are required.' })
  const key = `${req.ip}|${credentials.username}`
  const wait = lockoutRemaining(key)
  if (wait > 0)
    return void res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 1000)} seconds.` })

  const user = await db.findUserByName(credentials.username)
  const ok = await verifyPassword(credentials.password, user?.password_hash ?? (await dummyHash))
  if (!user || !ok) {
    recordFailure(key)
    return void res.status(401).json({ error: 'Incorrect username or password.' })
  }
  failures.delete(key)
  // Only said after a correct password, so it doesn't reveal which usernames exist.
  if (user.disabled_at)
    return void res.status(403).json({ error: 'This account has been disabled. Ask a FoxOS admin.' })
  await startSession(req, res, user.id)
  res.json(toPublic(user))
})

authRouter.post('/logout', async (req, res) => {
  const token = readCookie(req, COOKIE)
  if (token) await db.deleteSession(sha256(token))
  setSessionCookie(req, res, '', 0)
  res.status(204).end()
})

authRouter.post('/password', requireAuth, async (req, res) => {
  const { current, next } = (req.body ?? {}) as Record<string, unknown>
  if (typeof current !== 'string' || typeof next !== 'string')
    return void res.status(400).json({ error: 'Current and new password are required.' })
  const auth = res.locals.auth as Authenticated
  const invalid = validateNewCredentials(auth.user.username, next)
  if (invalid) return void res.status(400).json({ error: invalid })
  const key = `${req.ip}|${auth.user.username}`
  if (lockoutRemaining(key) > 0) return void res.status(429).json({ error: 'Too many attempts. Try again later.' })
  if (!(await verifyPassword(current, auth.user.password_hash))) {
    recordFailure(key)
    return void res.status(403).json({ error: 'Your current password is incorrect.' })
  }
  if (current === next) return void res.status(400).json({ error: 'Choose a different password.' })
  await db.updatePasswordHash(auth.user.id, await hashPassword(next))
  if (auth.user.must_change_password) await db.updateUser(auth.user.id, { must_change_password: 0 })
  // Changing the password signs out every other device.
  await db.deleteUserSessions(auth.user.id, auth.tokenHash)
  res.status(204).end()
})

export function startSessionCleanup() {
  const sweep = () => {
    void db.deleteExpiredSessions().catch((error) => console.error('Session cleanup failed', error))
    void db.pool
      .query('DELETE FROM foxos_app_activity WHERE hour < ?', [
        Math.floor(Date.now() / 86_400_000) * 86_400_000 - 179 * 86_400_000,
      ])
      .catch((error) => console.error('Activity cleanup failed', error))
    // Forget failed-login counters an hour after the last attempt.
    for (const [key, entry] of failures) if (Date.now() - entry.last > 60 * 60 * 1000) failures.delete(key)
  }
  sweep()
  setInterval(sweep, 60 * 60 * 1000).unref()
}
