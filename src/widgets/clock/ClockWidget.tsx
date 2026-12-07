import { useSettings } from '@/os/settings/store'
import { useNow } from '@/lib/useNow'
import type { WidgetProps } from '../types'
import type { ClockOptions } from '.'

export function ClockWidget({ options, size }: WidgetProps<ClockOptions>) {
  const now = useNow(options.showSeconds ? 1000 : 5000)
  const hour12 = !useSettings((s) => s.settings.use24HourClock)
  const timeZone = options.timezone || undefined
  const time = now.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: options.showSeconds ? '2-digit' : undefined,
    hour12,
    timeZone,
  })
  const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone })
  const fontSize = Math.max(
    18,
    Math.min(
      size.width / (options.showSeconds ? 5.2 : 3.8),
      size.height / (options.showDate || options.label ? 2.2 : 1.5),
    ),
  )

  return (
    <div className="flex h-full flex-col items-center justify-center px-3 text-center leading-tight">
      {options.label && (
        <div className="truncate text-[0.76rem] font-medium tracking-wide text-muted uppercase">{options.label}</div>
      )}
      <div className="font-semibold tabular-nums" style={{ fontSize }}>
        {time}
      </div>
      {options.showDate && size.h > 1 && <div className="truncate text-[0.82rem] text-muted">{date}</div>}
    </div>
  )
}
