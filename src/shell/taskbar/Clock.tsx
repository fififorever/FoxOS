import { useNow } from '@/lib/useNow'
import { useSettings } from '@/os/settings/store'

export function Clock() {
  const now = useNow()
  const hour12 = !useSettings((s) => s.settings.use24HourClock)
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-[0.8rem] font-medium tabular-nums">
        {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12 })}
      </span>
      <span className="text-[0.68rem] text-muted tabular-nums">
        {now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
      </span>
    </div>
  )
}
