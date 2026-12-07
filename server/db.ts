import mysql, { type PoolConnection } from 'mysql2/promise'
import { COLLECTIONS, type CollectionName, type StoredRecord } from '../shared/storage.ts'

import { databaseConfig } from './databaseConfig.ts'

export const pool = mysql.createPool({
  ...databaseConfig(),
  connectionLimit: 4,
  supportBigNumbers: true,
  ...(process.env.NODE_ENV === 'production' && { maxIdle: 1, idleTimeout: 30_000, gracefulEnd: true }),
})

export const collectionTable = (collection: CollectionName) => `foxos_${collection}`

/** Rows written before accounts existed belong to this placeholder owner until the first user claims them. */
const UNCLAIMED = ''

async function hasColumn(tableName: string, column: string): Promise<boolean> {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [tableName, column],
  )
  return (rows as unknown[]).length > 0
}

export async function migrate(): Promise<void> {
  // Kept outside generic collections so credentials never reach the browser or data exports.
  await pool.query(`CREATE TABLE IF NOT EXISTS foxos_gitea (
    user_id VARCHAR(36) NOT NULL PRIMARY KEY,
    token TEXT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`)

  await pool.query(
    `CREATE TABLE IF NOT EXISTS foxos_users (
      id CHAR(36) NOT NULL PRIMARY KEY,
      username VARCHAR(32) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  )
  await pool.query(
    `CREATE TABLE IF NOT EXISTS foxos_sessions (
      token_hash CHAR(64) NOT NULL PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      created_at BIGINT NOT NULL,
      expires_at BIGINT NOT NULL,
      INDEX (user_id),
      INDEX (expires_at)
    ) ENGINE=InnoDB`,
  )
  // Roles and account state (Management app). Added in place so existing accounts keep working.
  for (const [column, definition] of [
    ['role', "VARCHAR(16) NOT NULL DEFAULT 'user'"],
    ['disabled_at', 'BIGINT NULL'],
    ['must_change_password', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['last_seen_at', 'BIGINT NULL'],
    ['app_access', 'TEXT NULL'],
    ['admin_note', 'TEXT NULL'],
  ] as const) {
    if (!(await hasColumn('foxos_users', column)))
      await pool.query(`ALTER TABLE foxos_users ADD COLUMN ${column} ${definition}`)
  }
  for (const [column, definition] of [
    ['last_seen_at', 'BIGINT NULL'],
    ['user_agent', 'VARCHAR(255) NULL'],
  ] as const) {
    if (!(await hasColumn('foxos_sessions', column)))
      await pool.query(`ALTER TABLE foxos_sessions ADD COLUMN ${column} ${definition}`)
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS foxos_app_activity (
    user_id VARCHAR(36) NOT NULL,
    app_id VARCHAR(32) NOT NULL,
    hour BIGINT NOT NULL,
    opens INT UNSIGNED NOT NULL DEFAULT 0,
    active_ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
    first_at BIGINT NOT NULL,
    last_at BIGINT NOT NULL,
    PRIMARY KEY (user_id, hour, app_id),
    INDEX (hour)
  ) ENGINE=InnoDB`)
  await pool.query(
    `CREATE TABLE IF NOT EXISTS foxos_server_settings (
      name VARCHAR(64) NOT NULL PRIMARY KEY,
      value TEXT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  )
  await pool.query(
    `CREATE TABLE IF NOT EXISTS foxos_audit (
      id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      at BIGINT NOT NULL,
      actor_id VARCHAR(36) NULL,
      actor VARCHAR(64) NOT NULL,
      action VARCHAR(64) NOT NULL,
      target_id VARCHAR(36) NULL,
      target VARCHAR(64) NULL,
      detail TEXT NULL,
      INDEX (at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  )
  // Widget integrations live outside the collections so the generic data API can never return their secrets.
  await pool.query(
    `CREATE TABLE IF NOT EXISTS foxos_integrations (
      user_id VARCHAR(36) NOT NULL,
      id VARCHAR(64) NOT NULL,
      kind VARCHAR(32) NOT NULL,
      name VARCHAR(100) NOT NULL,
      url VARCHAR(500) NOT NULL,
      insecure_tls TINYINT(1) NOT NULL DEFAULT 0,
      secrets TEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (user_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  )
  // AniList connections (Anime app). The token is sealed (server/secrets.ts) and never leaves the server.
  await pool.query(
    `CREATE TABLE IF NOT EXISTS foxos_anilist (
      user_id VARCHAR(36) NOT NULL PRIMARY KEY,
      anilist_id INT NOT NULL,
      name VARCHAR(100) NOT NULL,
      avatar VARCHAR(500) NULL,
      site_url VARCHAR(500) NOT NULL,
      token TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  )
  for (const collection of COLLECTIONS) {
    const name = collectionTable(collection)
    await pool.query(
      `CREATE TABLE IF NOT EXISTS ${name} (
        user_id VARCHAR(36) NOT NULL,
        id VARCHAR(191) NOT NULL,
        data LONGTEXT NOT NULL,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (user_id, id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    )
    // Tables from before accounts existed are keyed by id alone.
    if (!(await hasColumn(name, 'user_id'))) {
      await pool.query(
        `ALTER TABLE ${name} ADD COLUMN user_id VARCHAR(36) NOT NULL DEFAULT '' FIRST, DROP PRIMARY KEY, ADD PRIMARY KEY (user_id, id)`,
      )
    }
  }
}

/** Gives data created before accounts existed to the first account. */
export async function claimUnownedData(userId: string): Promise<void> {
  for (const collection of COLLECTIONS) {
    await pool.query(`UPDATE ${collectionTable(collection)} SET user_id = ? WHERE user_id = ?`, [userId, UNCLAIMED])
  }
}

type Row = { data: string }

export async function getAll(userId: string, collection: CollectionName): Promise<StoredRecord[]> {
  const [rows] = await pool.query(`SELECT data FROM ${collectionTable(collection)} WHERE user_id = ?`, [userId])
  return (rows as Row[]).map((row) => JSON.parse(row.data) as StoredRecord)
}

export async function getOne(userId: string, collection: CollectionName, id: string): Promise<StoredRecord | null> {
  const [rows] = await pool.query(`SELECT data FROM ${collectionTable(collection)} WHERE user_id = ? AND id = ?`, [
    userId,
    id,
  ])
  const row = (rows as Row[])[0]
  return row ? (JSON.parse(row.data) as StoredRecord) : null
}

export async function putMany(userId: string, collection: CollectionName, records: StoredRecord[]): Promise<void> {
  if (records.length === 0) return
  const now = Date.now()
  // Chunk so a large import does not exceed max_allowed_packet in one statement.
  for (let i = 0; i < records.length; i += 200) {
    const chunk = records.slice(i, i + 200)
    await pool.query(
      `INSERT INTO ${collectionTable(collection)} (user_id, id, data, updated_at) VALUES ?
       ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
      [chunk.map((record) => [userId, record.id, JSON.stringify(record), now])],
    )
  }
}

export async function deleteMany(userId: string, collection: CollectionName, ids: string[]): Promise<void> {
  if (ids.length === 0) return
  await pool.query(`DELETE FROM ${collectionTable(collection)} WHERE user_id = ? AND id IN (?)`, [userId, ids])
}

export async function clear(userId: string, collection: CollectionName): Promise<void> {
  await pool.query(`DELETE FROM ${collectionTable(collection)} WHERE user_id = ?`, [userId])
}

/** Bytes of FoxOS data stored for one user. */
export async function usage(userId: string): Promise<number> {
  let total = 0
  for (const collection of COLLECTIONS) {
    const [rows] = await pool.query(
      `SELECT COALESCE(SUM(LENGTH(id) + LENGTH(data)), 0) AS bytes FROM ${collectionTable(collection)} WHERE user_id = ?`,
      [userId],
    )
    total += Number((rows as { bytes: number | string }[])[0]?.bytes ?? 0)
  }
  return total
}

export async function serverVersion(): Promise<string> {
  const [rows] = await pool.query('SELECT VERSION() AS v')
  return String((rows as { v: string }[])[0]?.v ?? 'unknown')
}

// ---- accounts & sessions ---------------------------------------------------

export type UserRow = {
  id: string
  username: string
  password_hash: string
  created_at: number
  role: 'user' | 'superuser'
  disabled_at: number | null
  must_change_password: number
  last_seen_at: number | null
  app_access: string | null
  admin_note?: string | null
}

const selectUsers = 'SELECT * FROM foxos_users'

export async function countUsers(): Promise<number> {
  const [rows] = await pool.query('SELECT COUNT(*) AS n FROM foxos_users')
  return Number((rows as { n: number }[])[0].n)
}

export async function findUserByName(username: string): Promise<UserRow | null> {
  const [rows] = await pool.query(`${selectUsers} WHERE username = ?`, [username])
  return (rows as UserRow[])[0] ?? null
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const [rows] = await pool.query(`${selectUsers} WHERE id = ?`, [id])
  return (rows as UserRow[])[0] ?? null
}

export type NewUser = Pick<
  UserRow,
  'id' | 'username' | 'password_hash' | 'created_at' | 'role' | 'must_change_password'
>

export async function insertUser(user: NewUser, connection: Pick<PoolConnection, 'query'> = pool): Promise<void> {
  await connection.query(
    'INSERT INTO foxos_users (id, username, password_hash, created_at, role, must_change_password) VALUES (?, ?, ?, ?, ?, ?)',
    [user.id, user.username, user.password_hash, user.created_at, user.role, user.must_change_password],
  )
}

export async function updatePasswordHash(userId: string, hash: string): Promise<void> {
  await pool.query('UPDATE foxos_users SET password_hash = ? WHERE id = ?', [hash, userId])
}

export async function insertSession(
  tokenHash: string,
  userId: string,
  expiresAt: number,
  userAgent = '',
): Promise<void> {
  const now = Date.now()
  await pool.query(
    'INSERT INTO foxos_sessions (token_hash, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
    [tokenHash, userId, now, expiresAt, now, userAgent.slice(0, 255)],
  )
}

export async function findSession(
  tokenHash: string,
): Promise<{ user_id: string; expires_at: number; last_seen_at?: number | null } | null> {
  const [rows] = await pool.query(
    'SELECT user_id, expires_at, last_seen_at FROM foxos_sessions WHERE token_hash = ? AND expires_at > ?',
    [tokenHash, Date.now()],
  )
  return (rows as { user_id: string; expires_at: number; last_seen_at?: number | null }[])[0] ?? null
}

export async function touchSession(tokenHash: string): Promise<void> {
  await pool.query('UPDATE foxos_sessions SET last_seen_at = ? WHERE token_hash = ?', [Date.now(), tokenHash])
}

export async function extendSession(tokenHash: string, expiresAt: number): Promise<void> {
  await pool.query('UPDATE foxos_sessions SET expires_at = ? WHERE token_hash = ?', [expiresAt, tokenHash])
}

export async function deleteSession(tokenHash: string): Promise<void> {
  await pool.query('DELETE FROM foxos_sessions WHERE token_hash = ?', [tokenHash])
}

/** Signs a user out everywhere except, optionally, the current session. */
export async function deleteUserSessions(userId: string, exceptTokenHash?: string): Promise<void> {
  await pool.query('DELETE FROM foxos_sessions WHERE user_id = ? AND token_hash <> ?', [userId, exceptTokenHash ?? ''])
}

export async function deleteExpiredSessions(): Promise<void> {
  await pool.query('DELETE FROM foxos_sessions WHERE expires_at <= ?', [Date.now()])
}

let ownerId: string | null = null

/** The first account created on this server. Account creation order never changes, so it is cached once known. */
export async function ownerUserId(): Promise<string | null> {
  if (ownerId) return ownerId
  const [rows] = await pool.query('SELECT id FROM foxos_users ORDER BY created_at ASC LIMIT 1')
  ownerId = (rows as { id: string }[])[0]?.id ?? null
  return ownerId
}

// ---- widget integrations -----------------------------------------------------

export type IntegrationRow = {
  id: string
  kind: string
  name: string
  url: string
  insecure_tls: number
  secrets: string
  updated_at: number
}

export async function listIntegrations(userId: string): Promise<IntegrationRow[]> {
  const [rows] = await pool.query(
    'SELECT id, kind, name, url, insecure_tls, secrets, updated_at FROM foxos_integrations WHERE user_id = ? ORDER BY name',
    [userId],
  )
  return rows as IntegrationRow[]
}

export async function getIntegration(userId: string, id: string): Promise<IntegrationRow | null> {
  const [rows] = await pool.query(
    'SELECT id, kind, name, url, insecure_tls, secrets, updated_at FROM foxos_integrations WHERE user_id = ? AND id = ?',
    [userId, id],
  )
  return (rows as IntegrationRow[])[0] ?? null
}

export async function putIntegration(userId: string, row: Omit<IntegrationRow, 'updated_at'>): Promise<void> {
  await pool.query(
    `INSERT INTO foxos_integrations (user_id, id, kind, name, url, insecure_tls, secrets, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE kind = VALUES(kind), name = VALUES(name), url = VALUES(url), insecure_tls = VALUES(insecure_tls), secrets = VALUES(secrets), updated_at = VALUES(updated_at)`,
    [userId, row.id, row.kind, row.name, row.url, row.insecure_tls, row.secrets, Date.now()],
  )
}

export async function deleteIntegration(userId: string, id: string): Promise<void> {
  await pool.query('DELETE FROM foxos_integrations WHERE user_id = ? AND id = ?', [userId, id])
}

// ---- AniList connections -------------------------------------------------------

export type AniListRow = {
  anilist_id: number
  name: string
  avatar: string | null
  site_url: string
  token: string
  expires_at: number
}

export async function getAniList(userId: string): Promise<AniListRow | null> {
  const [rows] = await pool.query(
    'SELECT anilist_id, name, avatar, site_url, token, expires_at FROM foxos_anilist WHERE user_id = ?',
    [userId],
  )
  return (rows as AniListRow[])[0] ?? null
}

export async function putAniList(userId: string, row: AniListRow): Promise<void> {
  await pool.query(
    `INSERT INTO foxos_anilist (user_id, anilist_id, name, avatar, site_url, token, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE anilist_id = VALUES(anilist_id), name = VALUES(name), avatar = VALUES(avatar), site_url = VALUES(site_url), token = VALUES(token), expires_at = VALUES(expires_at), updated_at = VALUES(updated_at)`,
    [userId, row.anilist_id, row.name, row.avatar, row.site_url, row.token, row.expires_at, Date.now()],
  )
}

export async function deleteAniList(userId: string): Promise<void> {
  await pool.query('DELETE FROM foxos_anilist WHERE user_id = ?', [userId])
}

export async function listAllUsers(): Promise<UserRow[]> {
  const [rows] = await pool.query(`${selectUsers} ORDER BY created_at`)
  return rows as UserRow[]
}

export async function updateUser(
  id: string,
  patch: Partial<
    Pick<
      UserRow,
      | 'role'
      | 'disabled_at'
      | 'must_change_password'
      | 'password_hash'
      | 'last_seen_at'
      | 'app_access'
      | 'username'
      | 'admin_note'
    >
  >,
): Promise<void> {
  const keys = Object.keys(patch) as (keyof typeof patch)[]
  if (!keys.length) return
  await pool.query(`UPDATE foxos_users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [
    ...keys.map((k) => patch[k]),
    id,
  ])
}

export async function countActiveSuperusers(): Promise<number> {
  const [rows] = await pool.query(
    "SELECT COUNT(*) AS n FROM foxos_users WHERE role = 'superuser' AND disabled_at IS NULL",
  )
  return Number((rows as { n: number }[])[0].n)
}

export async function sessionCounts(): Promise<Map<string, number>> {
  const [rows] = await pool.query(
    'SELECT user_id, COUNT(*) AS n FROM foxos_sessions WHERE expires_at > ? GROUP BY user_id',
    [Date.now()],
  )
  return new Map((rows as { user_id: string; n: number }[]).map((r) => [r.user_id, Number(r.n)]))
}

/** Removes an account and everything it owns: every collection, recordings, integrations, AniList, sessions. */
export async function deleteUserEverywhere(userId: string): Promise<void> {
  for (const collection of COLLECTIONS)
    await pool.query(`DELETE FROM ${collectionTable(collection)} WHERE user_id = ?`, [userId])
  for (const extra of ['foxos_integrations', 'foxos_anilist', 'foxos_gitea', 'foxos_sessions', 'foxos_app_activity'])
    await pool.query(`DELETE FROM ${extra} WHERE user_id = ?`, [userId])
  await pool.query('DELETE FROM foxos_users WHERE id = ?', [userId])
}

export async function getServerSetting(name: string): Promise<string | null> {
  const [rows] = await pool.query('SELECT value FROM foxos_server_settings WHERE name = ?', [name])
  return (rows as { value: string }[])[0]?.value ?? null
}

/** Typed access to a user's small settings shared by the background workers. */
export async function getKv<T>(userId: string, key: string): Promise<T | null> {
  return ((await getOne(userId, 'kv', key))?.value ?? null) as T | null
}

export const setKv = (userId: string, key: string, value: unknown) => putMany(userId, 'kv', [{ id: key, value }])

export async function setServerSetting(name: string, value: string | null): Promise<void> {
  if (value === null) await pool.query('DELETE FROM foxos_server_settings WHERE name = ?', [name])
  else
    await pool.query(
      'INSERT INTO foxos_server_settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
      [name, value],
    )
}

export type AuditRow = {
  id: number
  at: number
  actor: string
  action: string
  target: string | null
  detail: string | null
}

export async function audit(
  entry: {
    actorId: string | null
    actor: string
    action: string
    targetId?: string | null
    target?: string | null
    detail?: string | null
  },
  connection: Pick<PoolConnection, 'query'> = pool,
): Promise<void> {
  await connection.query(
    'INSERT INTO foxos_audit (at, actor_id, actor, action, target_id, target, detail) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      Date.now(),
      entry.actorId,
      entry.actor,
      entry.action,
      entry.targetId ?? null,
      entry.target ?? null,
      entry.detail ?? null,
    ],
  )
}

export async function listAudit(limit: number, userId?: string): Promise<AuditRow[]> {
  const [rows] = await pool.query(
    `SELECT id, at, actor, action, target, detail FROM foxos_audit${userId ? ' WHERE actor_id = ? OR target_id = ?' : ''} ORDER BY at DESC, id DESC LIMIT ?`,
    userId ? [userId, userId, limit] : [limit],
  )
  return (rows as AuditRow[]).map((r) => ({ ...r, id: Number(r.id), at: Number(r.at) }))
}

/** Failed reminder deliveries across every account, newest first. */
export async function recentDeliveryFailures(limit: number): Promise<{ user_id: string; data: string }[]> {
  const [rows] = await pool.query(
    `SELECT user_id, data FROM ${collectionTable('notificationlog')} WHERE JSON_VALUE(data, '$.status') = 'FAILED' ORDER BY updated_at DESC LIMIT ?`,
    [limit],
  )
  return rows as { user_id: string; data: string }[]
}

/** Drops a collection table that was retired, but only when it holds no data. */
// Tokens are sealed before this dedicated table is written; generic collection APIs cannot read it.
export async function getGiteaToken(userId: string): Promise<string | null> {
  const [rows] = await pool.query('SELECT token FROM foxos_gitea WHERE user_id = ?', [userId])
  return (rows as { token: string }[])[0]?.token ?? null
}
export async function putGiteaToken(userId: string, token: string): Promise<void> {
  await pool.query(
    'INSERT INTO foxos_gitea (user_id, token) VALUES (?, ?) ON DUPLICATE KEY UPDATE token=VALUES(token)',
    [userId, token],
  )
}
export async function deleteGiteaToken(userId: string): Promise<void> {
  await pool.query('DELETE FROM foxos_gitea WHERE user_id = ?', [userId])
}
