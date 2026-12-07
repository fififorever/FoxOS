import type { NextFunction, Request, Response } from 'express'
import type { AppAccessPolicy } from '../shared/admin.ts'
import {
  accountCanUseApp,
  canDisableSectionForEveryone,
  canManageApp,
  effectiveDisabledApps,
  validAppOverrides,
  type AppId,
  type AppOverrides,
} from '../shared/apps.ts'
import * as db from './db.ts'

let policy: AppAccessPolicy = { disabledByDefault: [], disabledForEveryone: [] }
const KEY = 'apps.accessPolicy'
const LEGACY_KEY = 'apps.disabledByDefault'

export const appPolicy = (): AppAccessPolicy => ({
  disabledByDefault: [...policy.disabledByDefault],
  disabledForEveryone: [...policy.disabledForEveryone],
})

export function validAppPolicy(value: unknown): value is AppAccessPolicy {
  const { disabledByDefault, disabledForEveryone } = (value ?? {}) as Partial<AppAccessPolicy>
  return (
    Array.isArray(disabledByDefault) &&
    disabledByDefault.every((id) => typeof id === 'string' && canManageApp(id)) &&
    Array.isArray(disabledForEveryone) &&
    disabledForEveryone.every((id) => typeof id === 'string' && canDisableSectionForEveryone(id))
  )
}

export async function loadAppPolicy() {
  const stored = await db.getServerSetting(KEY)
  const value: unknown =
    stored === null
      ? { disabledByDefault: JSON.parse((await db.getServerSetting(LEGACY_KEY)) ?? '[]'), disabledForEveryone: [] }
      : JSON.parse(stored)
  if (!value || typeof value !== 'object') throw new Error('Invalid app access policy')
  const { disabledByDefault, disabledForEveryone } = value as Record<string, unknown>
  if (
    ![disabledByDefault, disabledForEveryone].every(
      (list) => Array.isArray(list) && list.every((id) => typeof id === 'string'),
    )
  )
    throw new Error('Invalid app access policy')
  policy = {
    disabledByDefault: (disabledByDefault as string[]).filter(canManageApp),
    disabledForEveryone: (disabledForEveryone as string[]).filter(canDisableSectionForEveryone),
  }
}

export async function setAppPolicy(next: AppAccessPolicy) {
  const normalized = {
    disabledByDefault: [...new Set(next.disabledByDefault)],
    disabledForEveryone: [...new Set(next.disabledForEveryone)],
  }
  await db.setServerSetting(KEY, JSON.stringify(normalized))
  policy = normalized
  return appPolicy()
}

export function appOverrides(user: Pick<db.UserRow, 'app_access'>): AppOverrides {
  if (!user.app_access) return {}
  const value: unknown = JSON.parse(user.app_access)
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.values(value).some((enabled) => typeof enabled !== 'boolean')
  )
    throw new Error('Invalid account app access policy')
  const installed = Object.fromEntries(Object.entries(value).filter(([id]) => canManageApp(id)))
  if (!validAppOverrides(installed)) throw new Error('Invalid account app access policy')
  return installed
}

export const disabledApps = (user: Pick<db.UserRow, 'role' | 'app_access'>) =>
  effectiveDisabledApps(user.role, policy.disabledByDefault, appOverrides(user), policy.disabledForEveryone)
export const appAllowed = (user: Pick<db.UserRow, 'role' | 'app_access'>, id: AppId) =>
  accountCanUseApp({ role: user.role, disabledApps: disabledApps(user) }, id)

export async function usersWithApp(id: AppId) {
  return (await db.listAllUsers()).filter((user) => !user.disabled_at && appAllowed(user, id))
}

/** Use after authentication: service APIs enforce the same app policy as the shell. */
export function requireApp(...apps: AppId[]) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const user = (res.locals.auth as { user: db.UserRow }).user
    if (!apps.some((id) => appAllowed(user, id))) {
      return void res
        .status(403)
        .json({ error: 'This app is disabled for your account. Ask a superuser to enable it.' })
    }
    next()
  }
}
