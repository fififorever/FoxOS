/** Management app (superusers only). Shared by the browser and the API server. */
import type { Role } from './auth.ts'
import type { AppId, AppOverrides } from './apps.ts'

export type AdminUser = {
  id: string
  username: string
  role: Role
  createdAt: number
  disabledAt: number | null
  lastSeenAt: number | null
  mustChangePassword: boolean
  sessions: number
  storageBytes: number
  appOverrides: AppOverrides
  disabledApps: AppId[]
}

/** Returned once when an admin creates an account or resets a password. */
export type TempPassword = { user: AdminUser; password: string }

export type AppAccessPolicy = { disabledByDefault: AppId[]; disabledForEveryone: AppId[] }

export type ServerSettings = {
  /** null: follow the ALLOW_SIGNUP env var. */
  allowSignup: boolean | null
  serverNotificationsConfigured: boolean
}

export type ServerHealth = {
  version: string
  node: string
  database: string
  uptimeSec: number
  startedAt: number
  signup: { allowed: boolean; source: 'app' | 'env' }
  features: { name: string; ok: boolean; detail: string }[]
  workers: { name: string; running: boolean; detail: string }[]
  storage: { users: number; totalBytes: number }
}

export type AuditEntry = {
  id: number
  at: number
  actor: string
  action: string
  target: string | null
  detail: string | null
}

export type DeliveryFailure = {
  id: string
  at: number
  username: string
  channel: string
  type: string
  subject: string
  attempts: number
  error: string | null
}

export const AUDIT_ACTIONS: Record<string, string> = {
  'user.create': 'Created account',
  'user.password': 'Reset password',
  'user.role': 'Changed role',
  'user.disable': 'Disabled account',
  'user.enable': 'Enabled account',
  'user.signout': 'Signed out everywhere',
  'user.delete': 'Deleted account',
  'user.apps': 'Changed app access',
  'user.rename': 'Renamed account',
  'user.requirePassword': 'Required a password change',
  'user.note': 'Updated account note',
  'user.sessionRevoke': 'Revoked a device session',
  'settings.apps': 'Changed default app access',
  'settings.signup': 'Changed sign-ups',
  'settings.serverNotifications': 'Changed server notifications',
  'role.bootstrap': 'Granted superuser at startup',
}
