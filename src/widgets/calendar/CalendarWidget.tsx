import { CalendarClock } from 'lucide-react'
import { canUseApp } from '@/os/auth'
import { appointmentStore } from '@/os/care/stores'
import { launchApp } from '@/os/launch'
import { useRecords } from '@/os/personal/recordStore'
import { MonthCalendar } from '@/shell/ui/MonthCalendar'
import type { WidgetProps } from '../types'
import type { CalendarOptions } from '.'

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

export function CalendarWidget({ options, size }: WidgetProps<CalendarOptions>) {
  const appointments = useRecords(appointmentStore).filter((a) => canUseApp('appointments') && !a.cancelled)
  const days = new Set(options.showAppointments ? appointments.map((a) => dayKey(new Date(a.startsAt))) : [])
  const now = Date.now()
  const upcoming = options.showAppointments
    ? appointments.filter((a) => a.startsAt >= now).sort((a, b) => a.startsAt - b.startsAt)
    : []
  const room = Math.max(0, Math.floor((size.height - 250) / 30))

  return (
    <div className="flex h-full flex-col p-2">
      <MonthCalendar className="p-1.5" marked={(d) => days.has(dayKey(d))} />
      {room > 0 && upcoming.length > 0 && (
        <ul className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-hidden border-t border-line px-1 pt-1.5">
          {upcoming.slice(0, room).map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => launchApp('appointments', { id: a.id })}
                className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-[0.78rem] hover:bg-hover"
              >
                <CalendarClock size={13} className="shrink-0 text-faint" />
                <span className="min-w-0 flex-1 truncate">{a.title}</span>
                <span className="shrink-0 text-[0.7rem] text-faint">
                  {new Date(a.startsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
