import { useNow } from '@/lib/useNow'
import type { WidgetProps } from '../types'
import { WidgetMessage } from '../ui'
import type { CountdownOptions } from '.'

export function CountdownWidget({ options, size }: WidgetProps<CountdownOptions>) {
  const now = useNow(1000).getTime()
  const target = new Date(options.target).getTime()
  if (!options.target || Number.isNaN(target))
    return <WidgetMessage title="No date set" hint="Pick a date in the widget settings." />

  const diff = Math.abs(target - now)
  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  const minutes = Math.floor((diff % 3_600_000) / 60_000)
  const past = target < now
  const big = days > 0 ? `${days}` : `${hours}:${String(minutes).padStart(2, '0')}`
  const unit = days > 0 ? (days === 1 ? 'day' : 'days') : 'hours'

  return (
    <div className="flex h-full flex-col items-center justify-center px-2 text-center leading-tight">
      <div className="font-semibold tabular-nums" style={{ fontSize: Math.min(size.width / 3, size.height / 2.4, 64) }}>
        {big}
      </div>
      <div className="text-[0.76rem] text-muted">
        {unit} {past ? 'since' : 'until'}
      </div>
      <div className="mt-0.5 max-w-full truncate text-[0.84rem] font-medium">
        {options.label || new Date(target).toLocaleDateString()}
      </div>
      {days > 0 && size.h > 1 && (
        <div className="text-[0.7rem] text-faint tabular-nums">
          and {hours}h {minutes}m
        </div>
      )}
    </div>
  )
}
