import { BellOff, X } from 'lucide-react'
import { cn } from '@/lib/format'
import { notificationTime } from '@/lib/time'
import { useNow } from '@/lib/useNow'
import { useNotifications } from '@/os/notifications/store'
import { NotificationIcon } from './NotificationIcon'

/** Shared history and actions for the desktop panel and mobile sheet. */
export function NotificationHistory({ mobile = false }: { mobile?: boolean }) {
  const { history, remove, setCenterOpen } = useNotifications()
  const now = useNow(30_000).getTime()
  return (
    <div
      className={
        mobile ? 'min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3' : 'min-h-16 flex-1 space-y-1.5 overflow-y-auto'
      }
    >
      {history.length === 0 && (
        <div
          className={cn(
            'flex flex-col items-center text-center text-faint',
            mobile ? 'gap-2 py-16' : 'gap-1 py-6 text-[0.82rem]',
          )}
        >
          <BellOff size={mobile ? 26 : 20} />
          You're all caught up.
        </div>
      )}
      {history.map((notification) => (
        <div
          key={notification.id}
          className={mobile ? 'flex gap-3 rounded-2xl bg-hover p-3' : 'group flex gap-2.5 rounded-xl bg-hover p-2.5'}
        >
          <NotificationIcon notification={notification} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn('truncate font-semibold', !mobile && 'text-[0.82rem]')}>{notification.title}</span>
              <span className={cn('shrink-0 text-faint', mobile ? 'text-[0.76rem]' : 'text-[0.7rem]')}>
                {notificationTime(notification.time, now)}
              </span>
            </div>
            {notification.message && (
              <div className={cn('break-words text-muted', mobile ? 'text-[0.9rem]' : 'line-clamp-2 text-[0.78rem]')}>
                {notification.message}
              </div>
            )}
            {notification.action && (
              <button
                type="button"
                className={cn(
                  'font-medium text-accent',
                  mobile ? 'mt-1.5 text-[0.9rem]' : 'mt-1 text-[0.76rem] hover:underline',
                )}
                onClick={() => {
                  if (mobile) setCenterOpen(false)
                  notification.action?.run()
                }}
              >
                {notification.action.label}
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            className={cn(
              'self-start text-faint',
              mobile ? 'p-1' : 'rounded p-0.5 opacity-0 group-hover:opacity-100 hover:text-fg',
            )}
            onClick={() => remove(notification.id)}
          >
            <X size={mobile ? 16 : 13} />
          </button>
        </div>
      ))}
    </div>
  )
}
