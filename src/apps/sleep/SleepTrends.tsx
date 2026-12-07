import { useState } from 'react'
import type { CheckIn } from '@shared/care/models'
import { addDays, formatDay } from '@/lib/dates'
import type { CompletedSleepLog } from '@/os/sleep/store'
import { Segmented } from '@/shell/ui/controls'
import { formatSleepDuration } from './sleep'

type Night = { day: string; duration: number | null; quality: number | null }
const RANGES = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
] as const
const HOUR = 3_600_000
const shortDate = (day: string) => formatDay(day, { month: 'short', day: 'numeric' })

function Plot({ nights, metric }: { nights: Night[]; metric: 'duration' | 'quality' }) {
  const isDuration = metric === 'duration'
  const peak = Math.max(12, ...nights.map((night) => (night.duration ?? 0) / HOUR))
  const top = isDuration ? Math.ceil(peak / 3) * 3 : 5
  const bottom = isDuration ? 0 : 1
  const ticks = isDuration ? [top, (top * 2) / 3, top / 3, 0] : [5, 3, 1]
  const position = (value: number) => `${((value - bottom) * 100) / (top - bottom)}%`
  const label = isDuration ? 'Time in bed' : 'Sleep quality out of 5'
  const columns = nights.map((night) => night[metric])
  const description = nights
    .map((night) => {
      const value = night[metric]
      return `${shortDate(night.day)} ${value === null ? 'unlogged' : isDuration ? formatSleepDuration(value) : `${value} out of 5`}`
    })
    .join(', ')

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium">{isDuration ? 'Time in bed' : 'Sleep quality'}</h3>
      <div
        role="img"
        aria-label={`${label}. ${description}.`}
        className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-1"
      >
        <div className="relative h-24 text-right text-[0.7rem] tabular-nums text-faint" aria-hidden="true">
          {ticks.map((value) => (
            <span key={value} className="absolute right-2 translate-y-1/2" style={{ bottom: position(value) }}>
              {isDuration ? `${value}h` : value}
            </span>
          ))}
        </div>
        <div className="relative h-24" aria-hidden="true">
          {ticks.map((value) => (
            <span
              key={value}
              className="pointer-events-none absolute inset-x-0 border-b border-line"
              style={{ bottom: position(value) }}
            />
          ))}
          <div
            className="absolute inset-0 grid"
            style={{ gridTemplateColumns: `repeat(${nights.length}, minmax(0, 1fr))` }}
          >
            {columns.map((value, index) => (
              <div
                key={nights[index].day}
                className="relative flex h-full items-end justify-center"
                title={`${shortDate(nights[index].day)} · ${value === null ? 'Unlogged' : isDuration ? formatSleepDuration(value) : `${value}/5`}`}
              >
                {value !== null &&
                  (isDuration ? (
                    <span
                      className="w-[70%] max-w-12 rounded-t bg-accent/75 transition-[height] duration-200 motion-reduce:transition-none"
                      style={{ height: position(value / HOUR), minHeight: 2 }}
                    />
                  ) : (
                    <span
                      className="absolute w-[65%] max-w-2.5 min-w-1 translate-y-1/2 rounded-full bg-accent aspect-square transition-[bottom] duration-200 motion-reduce:transition-none"
                      style={{ bottom: position(value) }}
                    />
                  ))}
              </div>
            ))}
          </div>
          {columns.every((value) => value === null) && (
            <p className="absolute inset-0 grid place-items-center text-center text-xs text-muted">
              {isDuration ? 'No times logged in this range' : 'No ratings in this range'}
            </p>
          )}
        </div>
        {!isDuration && (
          <div className="col-start-2 mt-3 flex justify-between gap-1 text-[0.7rem] text-faint" aria-hidden="true">
            {[0, 1 / 3, 2 / 3, 1].map((part) => {
              const day = nights[Math.round(part * (nights.length - 1))].day
              return (
                <time key={day} dateTime={day} className="whitespace-nowrap">
                  {shortDate(day)}
                </time>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export function SleepTrends({
  logs,
  checkIns,
  today,
}: {
  logs: CompletedSleepLog[]
  checkIns: CheckIn[]
  today: string
}) {
  const [range, setRange] = useState<'7' | '30'>('7')
  const days = Number(range)
  const byDay = new Map<string, CompletedSleepLog>()
  for (const log of logs) {
    const current = byDay.get(log.day)
    if (!current || log.modified > current.modified) byDay.set(log.day, log)
  }
  const ratings = new Map(checkIns.map((checkIn) => [checkIn.day, checkIn.sleep]))
  const nights = Array.from({ length: days }, (_, index): Night => {
    const day = addDays(today, index - days + 1)
    const log = byDay.get(day)
    return {
      day,
      duration: log ? log.wakeAt - log.bedtimeAt : null,
      quality: ratings.has(day) ? (ratings.get(day) ?? null) : (log?.quality ?? null),
    }
  })
  const durations = nights.flatMap((night) => (night.duration === null ? [] : [night.duration]))
  const average = durations.length ? durations.reduce((sum, duration) => sum + duration, 0) / durations.length : null
  const hasData = nights.some((night) => night.duration !== null || night.quality !== null)

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-hover/30 p-4 @min-lg/app:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Sleep trends</h2>
          {average !== null && (
            <p className="text-sm tabular-nums text-muted" role="status">
              {formatSleepDuration(average)} average in bed · {durations.length} of {range} nights logged
            </p>
          )}
        </div>
        <Segmented value={range} onChange={setRange} options={RANGES.map((option) => ({ ...option }))} />
      </div>
      {hasData ? (
        <div className="space-y-5">
          <Plot nights={nights} metric="duration" />
          <Plot nights={nights} metric="quality" />
        </div>
      ) : (
        <p className="py-5 text-center text-sm text-muted">
          {logs.length
            ? `No sleep logged in the past ${range} days.`
            : 'Your sleep trends will appear after your first log.'}
        </p>
      )}
    </section>
  )
}
