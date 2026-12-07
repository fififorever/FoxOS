import { isAppId, type AppId } from './apps.ts'
import type { CareSettings } from './care/models.ts'

export type AppNotificationChannel = 'discord'
export type AppNotificationPreferences = Partial<Record<AppId, Partial<Record<AppNotificationChannel, boolean>>>>

/** Missing preferences preserve existing delivery, including the formerly Discord-only apps. */
export function appNotificationPreference(
  settings: CareSettings,
  appId: string,
  channel: AppNotificationChannel,
  fallback?: boolean,
): boolean {
  if (!isAppId(appId)) return false
  const saved = settings.appNotifications?.[appId]?.[channel]
  return typeof saved === 'boolean' ? saved : (fallback ?? true)
}

/** Global switches are connection-wide master controls; an app can never bypass them. */
export function appNotificationEnabled(
  settings: CareSettings,
  appId: string,
  channel: AppNotificationChannel,
): boolean {
  return settings.notifyDiscord && appNotificationPreference(settings, appId, channel)
}
