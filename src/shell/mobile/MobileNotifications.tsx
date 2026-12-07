import { X } from 'lucide-react'
import { useNotifications } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { Switch } from '@/shell/ui/controls'
import { NotificationHistory } from '@/shell/ui/NotificationHistory'

/** The notification center as a full-screen sheet. Same store as the desktop panel. */
export function MobileNotifications() {
  const { history, centerOpen, setCenterOpen, clearAll } = useNotifications()
  const doNotDisturb = useSettings((s) => s.settings.doNotDisturb)
  if (!centerOpen) return null
  return (
    <div className="animate-slide-up fixed inset-0 z-[8500] flex flex-col bg-surface-solid pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-fg">
      <header className="flex h-14 items-center justify-between px-4">
        <h2 className="text-[1.15rem] font-semibold">Notifications</h2>
        <div className="flex items-center gap-1">
          {history.length > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="h-9 rounded-lg px-3 text-[0.9rem] text-muted active:bg-hover"
            >
              Clear all
            </button>
          )}
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setCenterOpen(false)}
            className="flex h-10 w-10 items-center justify-center rounded-full active:bg-hover"
          >
            <X size={20} />
          </button>
        </div>
      </header>
      <NotificationHistory mobile />
      <div className="mx-3 mb-3 flex items-center justify-between rounded-2xl bg-hover px-4 py-3">
        <span>Do not disturb</span>
        <Switch
          label="Do not disturb"
          checked={doNotDisturb}
          onChange={(v) => useSettings.getState().update({ doNotDisturb: v })}
        />
      </div>
    </div>
  )
}
