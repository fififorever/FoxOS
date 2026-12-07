import type {
  AdminUser,
  AppAccessPolicy,
  AuditEntry,
  DeliveryFailure,
  ServerHealth,
  ServerSettings,
  TempPassword,
} from '@shared/admin'
import type { AppOverrides } from '@shared/apps'
import type { Role } from '@shared/auth'
import { apiRequest } from './api'
import type { InsightPeriod, ManagementInsights, UserInsights } from '@shared/adminInsights'

/** The Management app's API. Every route is checked server-side: only superusers get through. */
export const admin = {
  users: () => apiRequest<AdminUser[]>('/admin/users'),
  insights: (days: InsightPeriod) => apiRequest<ManagementInsights>(`/admin/insights?days=${days}`),
  userInsights: (id: string, days: InsightPeriod) =>
    apiRequest<UserInsights>(`/admin/users/${id}/insights?days=${days}`),
  saveNote: (id: string, note: string) =>
    apiRequest<{ note: string }>(`/admin/users/${id}/note`, { method: 'PUT', json: { note } }),
  revokeSession: (id: string, sessionId: string) =>
    apiRequest<void>(`/admin/users/${id}/sessions/${sessionId}`, { method: 'DELETE' }),
  appPolicy: () => apiRequest<AppAccessPolicy>('/admin/apps'),
  saveAppPolicy: (policy: AppAccessPolicy) =>
    apiRequest<AppAccessPolicy>('/admin/apps', { method: 'PUT', json: policy }),
  setApps: (id: string, overrides: AppOverrides) =>
    apiRequest<AdminUser>(`/admin/users/${id}/apps`, { method: 'PUT', json: { overrides } }),
  rename: (id: string, username: string) =>
    apiRequest<AdminUser>(`/admin/users/${id}/rename`, { method: 'POST', json: { username } }),
  requirePassword: (id: string) => apiRequest<AdminUser>(`/admin/users/${id}/require-password`, { method: 'POST' }),
  create: (username: string, role: Role, password?: string) =>
    apiRequest<TempPassword>('/admin/users', {
      method: 'POST',
      json: { username, role, password: password || undefined },
    }),
  resetPassword: (id: string) => apiRequest<TempPassword>(`/admin/users/${id}/password`, { method: 'POST' }),
  setRole: (id: string, role: Role) =>
    apiRequest<AdminUser>(`/admin/users/${id}/role`, { method: 'POST', json: { role } }),
  disable: (id: string) => apiRequest<AdminUser>(`/admin/users/${id}/disable`, { method: 'POST' }),
  enable: (id: string) => apiRequest<AdminUser>(`/admin/users/${id}/enable`, { method: 'POST' }),
  signOut: (id: string) => apiRequest<AdminUser>(`/admin/users/${id}/signout`, { method: 'POST' }),
  remove: (id: string, confirm: string) =>
    apiRequest<void>(`/admin/users/${id}`, { method: 'DELETE', json: { confirm } }),
  settings: () => apiRequest<ServerSettings>('/admin/settings'),
  saveSettings: (settings: Pick<ServerSettings, 'allowSignup'>) =>
    apiRequest<Pick<ServerSettings, 'allowSignup'>>('/admin/settings', { method: 'PUT', json: settings }),
  saveServerNotificationWebhook: (webhookUrl: string | null) =>
    apiRequest<Pick<ServerSettings, 'serverNotificationsConfigured'>>('/admin/settings/server-notifications', {
      method: 'PUT',
      json: { webhookUrl },
    }),
  testServerNotification: () => apiRequest<void>('/admin/settings/server-notifications/test', { method: 'POST' }),
  health: () => apiRequest<ServerHealth>('/admin/health'),
  audit: () => apiRequest<AuditEntry[]>('/admin/audit?limit=300'),
  deliveries: () => apiRequest<DeliveryFailure[]>('/admin/deliveries'),
}
