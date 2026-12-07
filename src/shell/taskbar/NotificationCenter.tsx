import { useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { useNotifications } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { taskbarReserve } from '@/os/windows/store'
import { Switch } from '../ui/controls'
import { NotificationHistory } from '../ui/NotificationHistory'
import { MonthCalendar } from '../ui/MonthCalendar'
import { useOverlayDismiss } from '../overlays/useOverlayDismiss'

export function NotificationCenter() {
  const { history, centerOpen, setCenterOpen, clearAll } = useNotifications()
  const doNotDisturb = useSettings((s) => s.settings.doNotDisturb)
  const ref = useRef<HTMLDivElement>(null)
  useOverlayDismiss(ref, centerOpen, () => setCenterOpen(false), '[data-tray-toggle]')

  if (!centerOpen) return null

  return (
    <div
      ref={ref}
      className="animate-slide-up glass fixed right-3 z-[8500] flex max-h-[min(640px,80vh)] w-[340px] flex-col gap-3 rounded-2xl bg-elevated p-3 text-fg shadow-window"
      style={{ bottom: taskbarReserve() + 4 }}
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-[0.9rem] font-semibold">Notifications</span>
        <button
          type="button"
          disabled={history.length === 0}
          onClick={clearAll}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[0.76rem] text-muted hover:bg-hover hover:text-fg disabled:opacity-30"
        >
          <Trash2 size={12} /> Clear all
        </button>
      </div>
      <NotificationHistory />
      <div className="flex items-center justify-between rounded-xl bg-hover px-3 py-2.5">
        <span className="text-[0.82rem]">Do not disturb</span>
        <Switch
          label="Do not disturb"
          checked={doNotDisturb}
          onChange={(v) => useSettings.getState().update({ doNotDisturb: v })}
        />
      </div>
      <MonthCalendar />
    </div>
  )
}
