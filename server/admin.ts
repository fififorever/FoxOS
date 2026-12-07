import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Router, type Response } from 'express'
import type {
  AdminUser,
  AuditEntry,
  DeliveryFailure,
  ServerHealth,
  ServerSettings,
  TempPassword,
} from '../shared/admin.ts'
import { USERNAME_PATTERN, validateNewCredentials, type Role } from '../shared/auth.ts'
import { oauthConfigured } from './anime/anilist.ts'
import { animeWorkerEnabled } from './anime/worker.ts'
import {
  currentSessionHash,
  currentUser,
  hashPassword,
  requireAuth,
  requireSuperuser,
  setSignupSetting,
  signupAllowed,
  signupSource,
} from './auth.ts'
import { careEnv } from './care/delivery.ts'
import * as db from './db.ts'
import { secretsConfigured, secretKeyFingerprint } from './secrets.ts'
import {
  notifyServer,
  parseServerNotificationWebhook,
  SERVER_NOTIFICATION_WEBHOOK,
  ServerNotificationError,
  testServerNotification,
} from './serverNotifications.ts'
import { validAppOverrides } from '../shared/apps.ts'
import { appOverrides, appPolicy, disabledApps, setAppPolicy, validAppPolicy } from './appAccess.ts'
import { ids } from './idGenerator.ts'
import {
  activityRows,
  managementInsight,
  revokeUserSession,
  storageSlices,
  userSessions,
} from './managementInsights.ts'
import { activityInsight, INSIGHT_PERIODS, type InsightPeriod, type UserInsights } from '../shared/adminInsights.ts'

const STARTED_AT = Date.now()
const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string })
  .version

export const adminRouter = Router()
adminRouter.use(requireAuth, requireSuperuser)

/** Readable, unambiguous temporary password (no 0/O, 1/l/I). Shown to the admin once. */
function tempPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(14)
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
  return `${chars.slice(0, 4)}-${chars.slice(4, 9)}-${chars.slice(9, 14)}`
}

async function toAdminUser(row: db.UserRow, sessions: Map<string, number>, storageBytes?: number): Promise<AdminUser> {
  return {
    id: row.id,
    username: row.username,
    role: row.role === 'superuser' ? 'superuser' : 'user',
    createdAt: Number(row.created_at),
    disabledAt: row.disabled_at ? Number(row.disabled_at) : null,
    lastSeenAt: row.last_seen_at ? Number(row.last_seen_at) : null,
    mustChangePassword: Boolean(row.must_change_password),
    sessions: sessions.get(row.id) ?? 0,
    storageBytes: storageBytes ?? (await db.usage(row.id)),
    appOverrides: appOverrides(row),
    disabledApps: disabledApps(row),
  }
}

const log = (res: Response, action: string, target: db.UserRow | null, detail?: string) => {
  const actor = currentUser(res)
  return db.audit({
    actorId: actor.id,
    actor: actor.username,
    action,
    targetId: target?.id ?? null,
    target: target?.username ?? null,
    detail: detail ?? null,
  })
}

/** Loads the target account, refusing changes to your own account where that could lock you out. */
async function target(res: Response, id: string, opts: { notSelf?: string } = {}): Promise<db.UserRow | null> {
  const row = await db.findUserById(id)
  if (!row) {
    res.status(404).json({ error: 'That account no longer exists.' })
    return null
  }
  if (opts.notSelf && row.id === currentUser(res).id) {
    res.status(400).json({ error: opts.notSelf })
    return null
  }
  return row
}

/** True when this change would leave the server with no active superuser. */
async function wouldOrphan(row: db.UserRow): Promise<boolean> {
  return row.role === 'superuser' && !row.disabled_at && (await db.countActiveSuperusers()) <= 1
}

// ---- users --------------------------------------------------------------------------

adminRouter.get('/users', async (_req, res) => {
  const [rows, sessions, storage] = await Promise.all([db.listAllUsers(), db.sessionCounts(), storageSlices()])
  res.json(
    await Promise.all(
      rows.map((r) =>
        toAdminUser(
          r,
          sessions,
          (storage.get(r.id) ?? []).reduce((n, s) => n + s.bytes, 0),
        ),
      ),
    ),
  )
})

function insightDays(value: unknown): InsightPeriod | null {
  return typeof value === 'string' && INSIGHT_PERIODS.includes(Number(value) as InsightPeriod)
    ? (Number(value) as InsightPeriod)
    : value === undefined
      ? 30
      : null
}

adminRouter.get('/insights', async (req, res) => {
  const days = insightDays(req.query.days)
  if (!days) return void res.status(400).json({ error: 'Choose a 7, 30, or 90 day period.' })
  const now = Date.now()
  const [rows, users] = await Promise.all([activityRows(days, now), db.listAllUsers()])
  res.json(
    managementInsight(
      rows,
      users.map((u) => u.id),
      days,
      now,
    ),
  )
})

adminRouter.get('/users/:id/insights', async (req, res) => {
  const days = insightDays(req.query.days)
  if (!days) return void res.status(400).json({ error: 'Choose a 7, 30, or 90 day period.' })
  const row = await target(res, String(req.params.id))
  if (!row) return
  const now = Date.now()
  const [activity, storage, sessions, audit] = await Promise.all([
    activityRows(days, now, row.id),
    storageSlices(row.id),
    userSessions(row.id, currentSessionHash(res)),
    db.listAudit(50, row.id),
  ])
  const body: UserInsights = {
    generatedAt: now,
    days,
    activity: activityInsight(activity, days, now),
    storage: storage.get(row.id) ?? [],
    sessions,
    audit,
    adminNote: row.admin_note ?? '',
  }
  res.json(body)
})

adminRouter.put('/users/:id/note', async (req, res) => {
  const note: unknown = req.body?.note
  if (typeof note !== 'string' || note.length > 2000)
    return void res.status(400).json({ error: 'Account notes can contain up to 2,000 characters.' })
  const row = await target(res, String(req.params.id))
  if (!row) return
  await db.updateUser(row.id, { admin_note: note.trim() || null })
  await log(res, 'user.note', row, note.trim() ? 'Updated internal account note' : 'Cleared internal account note')
  res.json({ note: note.trim() })
})

adminRouter.delete('/users/:id/sessions/:sessionId', async (req, res) => {
  const row = await target(res, String(req.params.id))
  if (!row) return
  const result = await revokeUserSession(row.id, String(req.params.sessionId), currentSessionHash(res))
  if (result === 'missing') return void res.status(404).json({ error: 'That session has already ended.' })
  if (result === 'current')
    return void res.status(400).json({ error: 'Use Settings to sign out of your current session.' })
  await log(res, 'user.sessionRevoke', row, 'Ended one device session')
  res.status(204).end()
})

adminRouter.get('/apps', (_req, res) => res.json(appPolicy()))

adminRouter.put('/apps', async (req, res) => {
  const next = {
    disabledByDefault: req.body?.disabledByDefault,
    // Older clients only manage defaults.
    disabledForEveryone: Object.hasOwn(req.body ?? {}, 'disabledForEveryone')
      ? req.body.disabledForEveryone
      : appPolicy().disabledForEveryone,
  }
  if (!validAppPolicy(next))
    return void res.status(400).json({
      error:
        'Choose optional apps or sections from the installed app list. Only optional sections can be disabled for everyone.',
    })
  const policy = await setAppPolicy(next)
  await log(
    res,
    'settings.apps',
    null,
    `Disabled by default: ${policy.disabledByDefault.join(', ') || 'none'}. Disabled for everyone: ${policy.disabledForEveryone.join(', ') || 'none'}.`,
  )
  res.json(policy)
})

adminRouter.put('/users/:id/apps', async (req, res) => {
  const overrides: unknown = req.body?.overrides
  if (!validAppOverrides(overrides))
    return void res.status(400).json({ error: 'App overrides must contain installed app IDs and true/false values.' })
  const row = await target(res, String(req.params.id))
  if (!row) return
  if (row.role === 'superuser')
    return void res.status(400).json({
      error: 'Account overrides apply to regular users. Server-wide section restrictions apply to superusers too.',
    })
  await db.updateUser(row.id, { app_access: JSON.stringify(overrides) })
  await log(
    res,
    'user.apps',
    row,
    Object.entries(overrides)
      .map(([id, enabled]) => `${id}: ${enabled ? 'enabled' : 'disabled'}`)
      .join(', ') || 'Using server defaults',
  )
  res.json(await toAdminUser((await db.findUserById(row.id))!, await db.sessionCounts()))
})

adminRouter.post('/users/:id/rename', async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
  if (!USERNAME_PATTERN.test(username))
    return void res
      .status(400)
      .json({ error: 'Usernames are 2 to 32 characters: lowercase letters, digits, "-" or "_".' })
  const row = await target(res, String(req.params.id), { notSelf: 'Ask another superuser to rename your account.' })
  if (!row) return
  try {
    await db.updateUser(row.id, { username })
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY')
      return void res.status(409).json({ error: 'That username is taken.' })
    throw error
  }
  await log(res, 'user.rename', row, `New username: ${username}`)
  res.json(await toAdminUser((await db.findUserById(row.id))!, await db.sessionCounts()))
})

adminRouter.post('/users/:id/require-password', async (req, res) => {
  const row = await target(res, String(req.params.id), { notSelf: 'Change your password from Settings, System.' })
  if (!row) return
  await db.updateUser(row.id, { must_change_password: 1 })
  await db.deleteUserSessions(row.id)
  await log(res, 'user.requirePassword', row)
  res.json(await toAdminUser((await db.findUserById(row.id))!, new Map()))
})

adminRouter.post('/users', async (req, res) => {
  const { username: raw, password: given, role: rawRole } = (req.body ?? {}) as Record<string, unknown>
  const username = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  const role: Role = rawRole === 'superuser' ? 'superuser' : 'user'
  if (!USERNAME_PATTERN.test(username))
    return void res
      .status(400)
      .json({ error: 'Usernames are 2 to 32 characters: lowercase letters, digits, "-" or "_".' })
  // A password the admin typed is still temporary: the new user chooses their own on first sign-in.
  const password = typeof given === 'string' && given ? given : tempPassword()
  const invalid = validateNewCredentials(username, password)
  if (invalid) return void res.status(400).json({ error: invalid })
  if (await db.findUserByName(username)) return void res.status(409).json({ error: 'That username is taken.' })
  const id = await ids.generate()
  try {
    await db.insertUser({
      id,
      username,
      password_hash: await hashPassword(password),
      created_at: Date.now(),
      role,
      must_change_password: 1,
    })
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY')
      return void res.status(409).json({ error: 'That username is taken.' })
    throw error
  }
  notifyServer({ id, username }, 'user.created_by_admin')
  const row = (await db.findUserById(id))!
  await log(res, 'user.create', row, role === 'superuser' ? 'as superuser' : undefined)
  const body: TempPassword = { user: await toAdminUser(row, new Map()), password }
  res.status(201).json(body)
})

adminRouter.post('/users/:id/password', async (req, res) => {
  const row = await target(res, String(req.params.id), { notSelf: 'Change your own password from Settings, System.' })
  if (!row) return
  const password = tempPassword()
  await db.updateUser(row.id, { password_hash: await hashPassword(password), must_change_password: 1 })
  // The old password may be known to someone else: end every session.
  await db.deleteUserSessions(row.id)
  await log(res, 'user.password', row)
  const body: TempPassword = { user: await toAdminUser((await db.findUserById(row.id))!, new Map()), password }
  res.json(body)
})

adminRouter.post('/users/:id/role', async (req, res) => {
  const role = (req.body as { role?: unknown })?.role
  if (role !== 'user' && role !== 'superuser')
    return void res.status(400).json({ error: 'Role must be "user" or "superuser".' })
  const row = await target(res, String(req.params.id), {
    notSelf: 'You cannot change your own role. Ask another superuser.',
  })
  if (!row) return
  if (role === 'user' && (await wouldOrphan(row)))
    return void res.status(400).json({ error: 'FoxOS needs at least one active superuser.' })
  await db.updateUser(row.id, { role })
  await log(res, 'user.role', row, `${row.role} → ${role}`)
  res.json(await toAdminUser((await db.findUserById(row.id))!, await db.sessionCounts()))
})

adminRouter.post('/users/:id/disable', async (req, res) => {
  const row = await target(res, String(req.params.id), { notSelf: 'You cannot disable your own account.' })
  if (!row) return
  if (await wouldOrphan(row)) return void res.status(400).json({ error: 'FoxOS needs at least one active superuser.' })
  await db.updateUser(row.id, { disabled_at: Date.now() })
  await db.deleteUserSessions(row.id)
  await log(res, 'user.disable', row)
  res.json(await toAdminUser((await db.findUserById(row.id))!, new Map()))
})

adminRouter.post('/users/:id/enable', async (req, res) => {
  const row = await target(res, String(req.params.id))
  if (!row) return
  await db.updateUser(row.id, { disabled_at: null })
  await log(res, 'user.enable', row)
  res.json(await toAdminUser((await db.findUserById(row.id))!, await db.sessionCounts()))
})

adminRouter.post('/users/:id/signout', async (req, res) => {
  const row = await target(res, String(req.params.id), { notSelf: 'Use Sign out in Settings for your own account.' })
  if (!row) return
  await db.deleteUserSessions(row.id)
  await log(res, 'user.signout', row)
  res.json(await toAdminUser(row, new Map()))
})

/** Permanent. Only for disabled accounts, and only with the username typed back as confirmation. */
adminRouter.delete('/users/:id', async (req, res) => {
  const row = await target(res, String(req.params.id), { notSelf: 'You cannot delete your own account.' })
  if (!row) return
  if (!row.disabled_at) return void res.status(400).json({ error: 'Disable the account before deleting it.' })
  if ((req.body as { confirm?: unknown })?.confirm !== row.username)
    return void res.status(400).json({ error: 'Type the username to confirm.' })
  const bytes = await db.usage(row.id)
  await db.deleteUserEverywhere(row.id)
  await log(res, 'user.delete', row, `${Math.round(bytes / 1024)} KB of data removed`)
  res.status(204).end()
})

// ---- server -------------------------------------------------------------------------

adminRouter.get('/settings', async (_req, res) => {
  const [value, webhook] = await Promise.all([
    db.getServerSetting('allowSignup'),
    db.getServerSetting(SERVER_NOTIFICATION_WEBHOOK),
  ])
  const body: ServerSettings = {
    allowSignup: value === null ? null : value === 'true',
    serverNotificationsConfigured: webhook !== null,
  }
  res.set('Cache-Control', 'no-store').json(body)
})

adminRouter.put('/settings', async (req, res) => {
  const { allowSignup } = (req.body ?? {}) as Partial<ServerSettings>
  if (allowSignup !== null && typeof allowSignup !== 'boolean')
    return void res.status(400).json({ error: 'allowSignup must be true, false or null.' })
  await setSignupSetting(allowSignup)
  await log(
    res,
    'settings.signup',
    null,
    allowSignup === null ? 'follow ALLOW_SIGNUP' : allowSignup ? 'open' : 'closed',
  )
  res.json({ allowSignup })
})

adminRouter.put('/settings/server-notifications', async (req, res) => {
  const webhook = parseServerNotificationWebhook(req.body?.webhookUrl)
  if (webhook === undefined) return void res.status(400).json({ error: 'Enter a public HTTPS webhook URL.' })
  try {
    await db.setServerSetting(SERVER_NOTIFICATION_WEBHOOK, webhook)
  } catch {
    console.error('[server notifications] Could not save webhook setting')
    return void res.status(500).json({ error: 'Could not save the notification webhook.' })
  }
  await log(res, 'settings.serverNotifications', null, webhook === null ? 'Removed webhook' : 'Saved webhook')
  res.json({ serverNotificationsConfigured: webhook !== null })
})

adminRouter.post('/settings/server-notifications/test', async (_req, res) => {
  try {
    if (!(await testServerNotification()))
      return void res.status(409).json({ error: 'Save a webhook before sending a test notification.' })
  } catch (error) {
    if (error instanceof ServerNotificationError) return void res.status(502).json({ error: error.message })
    throw error
  }
  res.status(204).end()
})

adminRouter.get('/health', async (_req, res) => {
  const users = await db.listAllUsers()
  let totalBytes = 0
  for (const u of users) totalBytes += await db.usage(u.id)
  const body: ServerHealth = {
    version: VERSION,
    node: process.version,
    database: await db.serverVersion(),
    uptimeSec: Math.round(process.uptime()),
    startedAt: STARTED_AT,
    signup: { allowed: signupAllowed(), source: signupSource() },
    features: [
      {
        name: 'HEP.gg IDs',
        ok: ids.configured,
        detail: ids.configured
          ? `Configured · ${ids.status().remote} remote / ${ids.status().local} local IDs this process${ids.status().coolingDown ? ' · retrying after an outage' : ''}`
          : 'Set HEPGG_ID_USERNAME and HEPGG_ID_TOKEN to use the ID service; local UUIDs are available as a fallback',
      },
      {
        name: 'Token storage',
        ok: secretsConfigured(),
        detail: secretsConfigured()
          ? `API encryption key fingerprint: ${secretKeyFingerprint()}`
          : 'Set WIDGET_SECRET_KEY to store integration and AniList tokens',
      },
      {
        name: 'Git (Gitea)',
        ok: secretsConfigured() && Boolean(process.env.GITEA_URL),
        detail: process.env.GITEA_URL
          ? 'Per-user connections on ' + process.env.GITEA_URL
          : 'Set GITEA_URL to enable Git connections',
      },
      {
        name: 'AniList sign-in',
        ok: oauthConfigured(),
        detail: oauthConfigured() ? 'Client configured' : 'ANILIST_CLIENT_ID / SECRET / REDIRECT_URI not set',
      },
      {
        name: 'Discord DMs',
        ok: careEnv.discordBotToken !== null,
        detail: careEnv.discordBotToken ? 'Bot token set' : 'DISCORD_BOT_TOKEN not set (webhooks still work)',
      },
      {
        name: 'Secure cookies',
        ok: process.env.COOKIE_SECURE === 'true',
        detail:
          process.env.COOKIE_SECURE === 'true' ? 'COOKIE_SECURE=true' : 'Set COOKIE_SECURE=true when served over https',
      },
    ],
    workers: [
      {
        name: 'Care reminders',
        running: process.env.CARE_WORKER !== 'false',
        detail: `every ${careEnv.tickMs / 1000}s`,
      },
      {
        name: 'Anime episodes',
        running: animeWorkerEnabled(),
        detail: `every ${Number(process.env.ANIME_TICK_MS ?? 300_000) / 1000}s`,
      },
    ],
    storage: { users: users.length, totalBytes },
  }
  res.json(body)
})

adminRouter.get('/audit', async (req, res) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200))
  const body: AuditEntry[] = await db.listAudit(limit)
  res.json(body)
})

adminRouter.get('/deliveries', async (_req, res) => {
  const [rows, users] = await Promise.all([db.recentDeliveryFailures(100), db.listAllUsers()])
  const names = new Map(users.map((u) => [u.id, u.username]))
  const body: DeliveryFailure[] = rows.map((r) => {
    const n = JSON.parse(r.data) as {
      id: string
      createdAt: number
      channel: string
      type: string
      subject: string
      attempts: number
      error: string | null
    }
    return {
      id: n.id,
      at: n.createdAt,
      username: names.get(r.user_id) ?? '(deleted account)',
      channel: n.channel,
      type: n.type,
      subject: n.subject,
      attempts: n.attempts,
      error: n.error,
    }
  })
  res.json(body)
})

// ---- startup ------------------------------------------------------------------------

/**
 * Every server needs a superuser. Accounts created before roles existed have none, so the
 * first account (the one that set the server up) is promoted once, and that is audited.
 */
export async function ensureSuperuser(): Promise<void> {
  if ((await db.countActiveSuperusers()) > 0) return
  const first = (await db.listAllUsers()).find((u) => !u.disabled_at)
  if (!first) return
  await db.updateUser(first.id, { role: 'superuser' })
  await db.audit({
    actorId: null,
    actor: 'system',
    action: 'role.bootstrap',
    targetId: first.id,
    target: first.username,
    detail: 'first account, no superuser existed',
  })
  console.log(`[admin] ${first.username} is now a superuser (no superuser existed)`)
}
