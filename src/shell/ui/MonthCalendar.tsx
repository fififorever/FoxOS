import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/format'
import { toDateString } from '@/lib/dates'
import { useNow } from '@/lib/useNow'

type Props = {
  marked?: (day: Date) => boolean
  className?: string
  selected?: string | null
  onSelect?: (day: string) => void
}

/** Month grid with today highlighted, optional selection, and dots for marked days. */
export function MonthCalendar({ marked, className = 'rounded-xl bg-hover p-3', selected, onSelect }: Props) {
  const today = useNow(60_000)
  const [offset, setOffset] = useState(0)
  const month = new Date(today.getFullYear(), today.getMonth() + offset, 1)
  const startDay = (month.getDay() + 6) % 7 // Monday first
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells = Array.from({ length: Math.ceil((startDay + daysInMonth) / 7) * 7 }, (_, i) => i - startDay + 1)
  const isToday = (day: number) => offset === 0 && day === today.getDate()
  const selectable = !!onSelect

  return (
    <div className={className}>
      <div className={cn('flex items-center justify-between', selectable ? 'mb-1.5' : 'mb-2')}>
        <span className={cn('font-semibold', selectable ? 'pl-1 text-[0.82rem]' : 'text-[0.86rem]')}>
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </span>
        <div className={cn('flex', !selectable && 'gap-1')}>
          <button
            type="button"
            aria-label="Previous month"
            className="rounded p-1 text-muted hover:bg-hover hover:text-fg"
            onClick={() => setOffset(offset - 1)}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            aria-label="Next month"
            className="rounded p-1 text-muted hover:bg-hover hover:text-fg"
            onClick={() => setOffset(offset + 1)}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
      <div className={cn('grid grid-cols-7 text-center', selectable ? 'text-[0.72rem]' : 'gap-y-1 text-[0.74rem]')}>
        {(selectable ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']).map((d, i) => (
          <span key={i} className={cn('text-faint', selectable && 'pb-1')}>
            {d}
          </span>
        ))}
        {cells.map((day, i) => {
          const inMonth = day >= 1 && day <= daysInMonth
          if (!inMonth && selectable) return <span key={i} />
          const date = new Date(month.getFullYear(), month.getMonth(), day)
          const key = toDateString(date)
          const highlighted = selectable ? key === selected : isToday(day)
          let tone = 'text-fg'
          if (!inMonth) tone = 'invisible'
          else if (highlighted) tone = 'bg-accent font-semibold text-accent-fg'
          else if (selectable) tone = isToday(day) ? 'text-accent ring-1 ring-accent/60' : 'hover:bg-hover'
          const dayClass = cn(
            'relative mx-auto flex items-center justify-center rounded-full tabular-nums',
            selectable ? 'h-7 w-7 transition' : 'h-6 w-6',
            tone,
          )
          const content = (
            <>
              {day}
              {inMonth && marked?.(date) && (
                <span
                  className={cn(
                    'absolute h-1 w-1 rounded-full',
                    selectable ? 'bottom-0.5' : 'bottom-0',
                    highlighted ? 'bg-accent-fg' : 'bg-accent',
                  )}
                />
              )}
            </>
          )
          if (onSelect) {
            return (
              <button key={i} type="button" title={key} onClick={() => onSelect(key)} className={dayClass}>
                {content}
              </button>
            )
          }
          return (
            <span key={i} className={dayClass}>
              {content}
            </span>
          )
        })}
      </div>
    </div>
  )
}
