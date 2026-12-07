import { toDateString } from '@/lib/dates'
import type { DateString } from '@/os/personal/models'
import { MonthCalendar } from '@/shell/ui/MonthCalendar'

type Props = {
  /** Days that have at least one entry. */
  marked: Set<DateString>
  selected: DateString | null
  onSelect: (date: DateString) => void
}

/** Month grid with a dot under days that have journal entries. */
export function JournalCalendar({ marked, selected, onSelect }: Props) {
  return (
    <MonthCalendar
      marked={(day) => marked.has(toDateString(day))}
      selected={selected}
      onSelect={onSelect}
      className="rounded-xl bg-hover/60 p-2.5 ring-1 ring-line"
    />
  )
}
