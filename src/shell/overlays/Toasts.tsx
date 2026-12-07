import { X } from 'lucide-react'
import { useNotifications } from '@/os/notifications/store'
import { taskbarReserve } from '@/os/windows/store'
import { useSettings } from '@/os/settings/store'
import { NotificationIcon } from '../ui/NotificationIcon'

export function Toasts() {
  const toasts = useNotifications((s) => s.toasts)
  const history = useNotifications((s) => s.history)
  const dismiss = useNotifications((s) => s.dismissToast)
  useSettings((s) => s.settings.taskbarStyle)
  const visible = toasts.map((id) => history.find((n) => n.id === id)).filter((n) => n !== undefined)

  return (
    <div
      className="pointer-events-none fixed right-3 z-[9000] flex w-80 flex-col gap-2"
      style={{ bottom: taskbarReserve() + 8 }}
    >
      {visible.map((n) => (
        <div
          key={n.id}
          role="status"
          className="animate-toast-in glass pointer-events-auto flex gap-3 rounded-xl bg-elevated p-3 text-fg shadow-window"
        >
          <div className="pt-0.5">
            <NotificationIcon notification={n} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[0.86rem] font-semibold">{n.title}</div>
            {n.message && <div className="mt-0.5 line-clamp-3 text-[0.8rem] break-words text-muted">{n.message}</div>}
            {n.action && (
              <button
                type="button"
                className="mt-2 rounded-md bg-hover px-2.5 py-1 text-[0.78rem] font-medium text-accent hover:bg-line-strong"
                onClick={() => {
                  n.action!.run()
                  dismiss(n.id)
                }}
              >
                {n.action.label}
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            className="self-start rounded p-0.5 text-faint hover:bg-hover hover:text-fg"
            onClick={() => dismiss(n.id)}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
