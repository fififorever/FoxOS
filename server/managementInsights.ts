import { createHash } from 'node:crypto'
import { Router } from 'express'
import { isAppId } from '../shared/apps.ts'
import { COLLECTIONS } from '../shared/storage.ts'
import {
  activityInsight,
  DAY_MS,
  dayKey,
  HOUR_MS,
  periodStart,
  type ActivityBucket,
  type ActivityEvent,
  type InsightPeriod,
  type ManagementInsights,
  type StorageSlice,
  type UserSession,
} from '../shared/adminInsights.ts'
import { appAllowed } from './appAccess.ts'
import { currentSessionHash, currentUser, requireAuth } from './auth.ts'
import { collectionTable, pool } from './db.ts'

/** Only server-derived identity and time are accepted; activity never includes document content. */
export const activityRouter = Router()
activityRouter.use(requireAuth)
const rates = new Map<string, { at: number; count: number }>()
activityRouter.post('/', async (req, res) => {
  const events: unknown = req.body?.events
  if (
    !Array.isArray(events) ||
    events.length < 1 ||
    events.length > 35 ||
    !events.every((e: unknown) => {
      if (!e || typeof e !== 'object') return false
      const { appId, opens, activeMs } = e as Record<string, unknown>
      return (
        typeof appId === 'string' &&
        isAppId(appId) &&
        Number.isInteger(opens) &&
        Number(opens) >= 0 &&
        Number(opens) <= 20 &&
        Number.isInteger(activeMs) &&
        Number(activeMs) >= 0 &&
        Number(activeMs) <= 60_000 &&
        (Number(opens) > 0 || Number(activeMs) > 0)
      )
    })
  )
    return void res.status(400).json({ error: 'Invalid activity batch.' })
  const batch = events as ActivityEvent[]
  if (
    batch.reduce((n, e) => n + e.activeMs, 0) > 60_000 ||
    batch.reduce((n, e) => n + e.opens, 0) > 20 ||
    new Set(batch.map((e) => e.appId)).size !== batch.length
  ) {
    return void res.status(400).json({ error: 'Activity batch exceeds its limits.' })
  }
  const user = currentUser(res)
  if (batch.some((e) => !appAllowed(user, e.appId)))
    return void res.status(403).json({ error: 'Activity is limited to apps available to your account.' })
  const now = Date.now()
  for (const [key, value] of rates) if (now - value.at >= 60_000) rates.delete(key)
  const key = currentSessionHash(res)
  const rate = rates.get(key) ?? { at: now, count: 0 }
  if (++rate.count > 30) return void res.status(429).json({ error: 'Activity is being sent too often.' })
  rates.set(key, rate)
  await pool.query(
    `INSERT INTO foxos_app_activity (user_id, app_id, hour, opens, active_ms, first_at, last_at) VALUES ?
    ON DUPLICATE KEY UPDATE opens = opens + VALUES(opens), active_ms = active_ms + VALUES(active_ms), last_at = GREATEST(last_at, VALUES(last_at))`,
    [batch.map((e) => [user.id, e.appId, Math.floor(now / HOUR_MS) * HOUR_MS, e.opens, e.activeMs, now, now])],
  )
  res.status(204).end()
})

export async function activityRows(days: InsightPeriod, now: number, userId?: string): Promise<ActivityBucket[]> {
  const [rows] = await pool.query(
    `SELECT user_id, app_id, hour, opens, active_ms, first_at, last_at FROM foxos_app_activity
    WHERE hour >= ?${userId ? ' AND user_id = ?' : ''} ORDER BY hour`,
    [periodStart(now, days) - days * DAY_MS, ...(userId ? [userId] : [])],
  )
  return (
    rows as {
      user_id: string
      app_id: string
      hour: number
      opens: number
      active_ms: number
      first_at: number
      last_at: number
    }[]
  )
    .filter((r) => isAppId(r.app_id))
    .map((r) => ({
      userId: r.user_id,
      appId: r.app_id as ActivityBucket['appId'],
      hour: Number(r.hour),
      opens: Number(r.opens),
      activeMs: Number(r.active_ms),
      firstAt: Number(r.first_at),
      lastAt: Number(r.last_at),
    }))
}

/** One metadata query, independent of account count. The query reads sizes and timestamps. */
export async function storageSlices(userId?: string): Promise<Map<string, StorageSlice[]>> {
  // Older tables can use the database's default collation.
  // Normalize both text outputs, without changing stored data or indexed filters.
  const ownerColumn = 'CONVERT(user_id USING utf8mb4) COLLATE utf8mb4_bin AS user_id'
  const collectionColumn = (name: string) => `_utf8mb4'${name}' COLLATE utf8mb4_bin AS collection`
  const queries = COLLECTIONS.map(
    (collection) => `SELECT ${ownerColumn}, ${collectionColumn(collection)}, COUNT(*) AS records,
    COALESCE(SUM(LENGTH(id) + LENGTH(data)), 0) AS bytes, MAX(updated_at) AS updatedAt FROM ${collectionTable(collection)}${userId ? ' WHERE user_id = ?' : ''} GROUP BY user_id`,
  )
  const [rows] = await pool.query(queries.join(' UNION ALL '), userId ? queries.map(() => userId) : [])
  const result = new Map<string, StorageSlice[]>()
  for (const r of rows as (StorageSlice & { user_id: string })[]) {
    const slices = result.get(r.user_id) ?? []
    slices.push({
      collection: r.collection,
      records: Number(r.records),
      bytes: Number(r.bytes),
      updatedAt: r.updatedAt == null ? null : Number(r.updatedAt),
    })
    result.set(r.user_id, slices)
  }
  for (const slices of result.values()) slices.sort((a, b) => b.bytes - a.bytes)
  return result
}

export function managementInsight(
  rows: ActivityBucket[],
  userIds: string[],
  days: InsightPeriod,
  now: number,
): ManagementInsights {
  const allowed = new Set(userIds)
  rows = rows.filter((r) => allowed.has(r.userId))
  const start = periodStart(now, days)
  const active = new Map<string, Set<string>>()
  const adoption = new Map<ActivityBucket['appId'], Set<string>>()
  for (const row of rows) {
    if (row.hour < start || row.hour > now) continue
    const date = dayKey(row.hour)
    const users = active.get(date) ?? new Set<string>()
    users.add(row.userId)
    active.set(date, users)
    const appUsers = adoption.get(row.appId) ?? new Set<string>()
    appUsers.add(row.userId)
    adoption.set(row.appId, appUsers)
  }
  const activity = activityInsight(rows, days, now)
  const byUser = new Map<string, ActivityBucket[]>()
  for (const row of rows) {
    const list = byUser.get(row.userId) ?? []
    list.push(row)
    byUser.set(row.userId, list)
  }
  return {
    generatedAt: now,
    days,
    activity,
    dailyActive: activity.daily.map((d) => ({ day: d.day, users: active.get(d.day)?.size ?? 0 })),
    appAdoption: [...adoption]
      .map(([appId, users]) => ({ appId, users: users.size }))
      .sort((a, b) => b.users - a.users || a.appId.localeCompare(b.appId)),
    users: userIds
      .map((userId) => {
        const insight = activityInsight(byUser.get(userId) ?? [], days, now)
        return { userId, ...insight.totals, lastAt: insight.lastAt }
      })
      .sort((a, b) => b.activeMs - a.activeMs || b.opens - a.opens),
  }
}

type SessionRow = {
  token_hash: string
  created_at: number
  expires_at: number
  last_seen_at: number | null
  user_agent: string | null
}
// A second, domain-separated hash is safe to expose; it is neither a cookie nor a database token hash.
const sessionId = (hash: string) => createHash('sha256').update(`foxos-management-session:${hash}`).digest('hex')
const deviceName = (agent: string | null) => {
  if (!agent) return 'Unknown device (older session)'
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Firefox\//.test(agent)
      ? 'Firefox'
      : /Chrome\//.test(agent)
        ? 'Chrome'
        : /Safari\//.test(agent)
          ? 'Safari'
          : 'Browser'
  const os = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad/.test(agent)
      ? 'iOS'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Macintosh/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : 'unknown OS'
  return `${browser} on ${os}`
}
async function sessionRows(userId: string): Promise<SessionRow[]> {
  const [rows] = await pool.query(
    'SELECT token_hash, created_at, expires_at, last_seen_at, user_agent FROM foxos_sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC',
    [userId, Date.now()],
  )
  return rows as SessionRow[]
}
export async function userSessions(userId: string, currentHash: string): Promise<UserSession[]> {
  return (await sessionRows(userId)).map((r) => ({
    id: sessionId(r.token_hash),
    createdAt: Number(r.created_at),
    expiresAt: Number(r.expires_at),
    lastSeenAt: r.last_seen_at == null ? null : Number(r.last_seen_at),
    device: deviceName(r.user_agent),
    current: r.token_hash === currentHash,
  }))
}
export async function revokeUserSession(
  userId: string,
  id: string,
  currentHash: string,
): Promise<'missing' | 'current' | 'revoked'> {
  const row = (await sessionRows(userId)).find((r) => sessionId(r.token_hash) === id)
  if (!row) return 'missing'
  if (row.token_hash === currentHash) return 'current'
  await pool.query('DELETE FROM foxos_sessions WHERE user_id = ? AND token_hash = ?', [userId, row.token_hash])
  return 'revoked'
}
