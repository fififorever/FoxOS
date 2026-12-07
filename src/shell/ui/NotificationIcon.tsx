import { AlertCircle, Bell, CheckCircle2 } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import type { FoxNotification } from '@/os/notifications/store'
import { AppIcon } from './AppIcon'

export function NotificationIcon({ notification }: { notification: FoxNotification }) {
  const { icon, tone } = notification
  if (typeof icon === 'string' && getApp(icon)) return <AppIcon appId={icon} size={30} />
  if (icon && typeof icon !== 'string') return <>{icon}</>
  if (tone === 'error') return <AlertCircle className="text-red-400" size={26} />
  if (tone === 'success') return <CheckCircle2 className="text-emerald-400" size={26} />
  return <Bell className="text-accent" size={24} />
}
