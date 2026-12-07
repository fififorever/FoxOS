import type { ReactNode } from 'react'
import { create } from 'zustand'
import { uid } from '@/lib/id'
import { useSettings } from '../settings/store'

export type NotificationAction = { label: string; run: () => void }

export type NotificationInput = {
  title: string
  message?: string
  /** Either an app id (its icon is used) or a custom node. */
  icon?: string | ReactNode
  /** Milliseconds the toast stays visible. 0 keeps it until dismissed. */
  duration?: number
  action?: NotificationAction
  tone?: 'info' | 'success' | 'error'
}

export type FoxNotification = NotificationInput & { id: string; time: number; read: boolean }

type NotificationState = {
  history: FoxNotification[]
  toasts: string[]
  centerOpen: boolean
  dismissToast: (id: string) => void
  remove: (id: string) => void
  clearAll: () => void
  markAllRead: () => void
  setCenterOpen: (open: boolean) => void
}

export const useNotifications = create<NotificationState>((set) => ({
  history: [],
  toasts: [],
  centerOpen: false,
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t !== id) })),
  remove: (id) =>
    set((s) => ({ history: s.history.filter((n) => n.id !== id), toasts: s.toasts.filter((t) => t !== id) })),
  clearAll: () => set({ history: [], toasts: [] }),
  markAllRead: () => set((s) => ({ history: s.history.map((n) => ({ ...n, read: true })) })),
  setCenterOpen: (open) =>
    set((s) => ({ centerOpen: open, history: open ? s.history.map((n) => ({ ...n, read: true })) : s.history })),
}))

/** OS-wide notification API available to every app. */
export function notify(input: NotificationInput): string {
  const id = uid()
  const notification: FoxNotification = { duration: 5000, tone: 'info', ...input, id, time: Date.now(), read: false }
  const quiet = useSettings.getState().settings.doNotDisturb
  useNotifications.setState((s) => ({
    history: [notification, ...s.history].slice(0, 100),
    toasts: quiet ? s.toasts : [...s.toasts, id].slice(-4),
  }))
  if (!quiet && notification.duration) {
    setTimeout(() => useNotifications.getState().dismissToast(id), notification.duration)
  }
  return id
}
