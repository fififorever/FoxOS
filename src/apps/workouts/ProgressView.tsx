import { useState } from 'react'
import { Activity, CalendarDays, TrendingUp } from 'lucide-react'
import { addDays, fromDateString } from '@/lib/dates'
import { careToday } from '@/os/care/services'
import type { Workout, WorkoutLog } from '@/os/workouts/store'
import { Segmented, Select } from '@/shell/ui/controls'
import { workoutProgress } from './progress'

const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 })
const shortDay = (day: string) => fromDateString(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export function ProgressView({ workouts, logs }: { workouts: Workout[]; logs: WorkoutLog[] }) {
  const [range, setRange] = useState('28')
  const [exercise, setExercise] = useState('')
  const [chosenUnit, setChosenUnit] = useState('')
  const [metric, setMetric] = useState<'sessions' | 'sets' | 'volume'>('sessions')
  const [selectedDay, setSelectedDay] = useState('')
  const end = careToday()
  const length = Number(range)
  const names = new Map(logs.map((log) => [log.workoutId, log.name]))
  for (const workout of workouts) names.set(workout.id, workout.name + (workout.archived ? ' (archived)' : ''))
  const units = [
    ...new Set(
      logs.filter((log) => (!exercise || log.workoutId === exercise) && log.day <= end).map((log) => log.unit),
    ),
  ].sort()
  const unit = units.includes(chosenUnit) ? chosenUnit : (units[0] ?? '')
  const data = workoutProgress(logs, end, length, exercise, metric === 'volume' ? unit : '')
  const previous = workoutProgress(logs, addDays(end, -length), length, exercise, metric === 'volume' ? unit : '')
  const total = data.days.reduce((sum, day) => sum + day[metric], 0)
  const before = previous.days.reduce((sum, day) => sum + day[metric], 0)
  const label = metric === 'volume' ? unit || 'volume' : metric
  const peak = Math.max(1, ...data.days.map((day) => day[metric]))
  const day = data.days.find((d) => d.day === selectedDay)
  const activeDay = day?.day ?? end
  const details = data.selected.filter((log) => log.day === activeDay)
  const weeks = Array.from({ length: Math.ceil(length / 7) }, (_, i) => {
    const days = data.days.slice(i * 7, i * 7 + 7)
    return { start: days[0].day, end: days.at(-1)!.day, value: days.reduce((sum, d) => sum + d[metric], 0) }
  })
  const weeklyPeak = Math.max(1, ...weeks.map((week) => week.value))
  const offset = (fromDateString(data.days[0].day).getDay() + 6) % 7
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block text-xs text-muted">Exercise</span>
          <Select
            className="max-w-64"
            value={exercise}
            onChange={(e) => {
              setExercise(e.target.value)
              setSelectedDay('')
            }}
          >
            <option value="">All exercises</option>
            {[...names]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </Select>
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-muted">Period ending today</span>
          <Select
            value={range}
            onChange={(e) => {
              setRange(e.target.value)
              setSelectedDay('')
            }}
          >
            <option value="28">Last 4 weeks</option>
            <option value="84">Last 12 weeks</option>
            <option value="182">Last 26 weeks</option>
          </Select>
        </label>
        <Segmented
          value={metric}
          onChange={setMetric}
          options={[
            { value: 'sessions', label: 'Sessions' },
            { value: 'sets', label: 'Sets' },
            { value: 'volume', label: 'Volume' },
          ]}
        />
        {metric === 'volume' && (
          <label className="space-y-1">
            <span className="block text-xs text-muted">Volume unit</span>
            <Select value={unit} onChange={(e) => setChosenUnit(e.target.value)}>
              {units.length ? (
                units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))
              ) : (
                <option value="">No units yet</option>
              )}
            </Select>
          </label>
        )}
      </div>
      <p className="text-xs text-muted">
        {metric === 'volume'
          ? 'Volume = sets × amount per set. Each unit is tracked separately.'
          : 'Each logged exercise counts as one session. Rest days stay visible.'}{' '}
        Dates follow your Care timezone.
      </p>
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-line bg-hover/40 p-4">
          <Activity size={18} className="mb-2 text-accent" />
          <p className="text-2xl font-semibold">{number(total)}</p>
          <p className="text-xs text-muted">{label} this period</p>
        </div>
        <div className="rounded-xl border border-line bg-hover/40 p-4">
          <CalendarDays size={18} className="mb-2 text-accent" />
          <p className="text-2xl font-semibold">
            {data.activeDays}
            <span className="text-sm text-muted"> / {length}</span>
          </p>
          <p className="text-xs text-muted">days with activity</p>
        </div>
        <div className="rounded-xl border border-line bg-hover/40 p-4">
          <TrendingUp size={18} className="mb-2 text-accent" />
          <p className="text-2xl font-semibold">
            {before ? `${total >= before ? '+' : ''}${number(((total - before) / before) * 100)}%` : '—'}
          </p>
          <p className="text-xs text-muted">
            {before ? `vs. previous ${length} days` : 'No activity in previous period'}
          </p>
        </div>
      </div>
      {data.selected.length === 0 && (
        <p className="rounded-xl border border-dashed border-line p-4 text-muted">
          No workouts in this selection yet. Log a workout or choose another exercise or period to see your progress.
        </p>
      )}
      <section className="rounded-xl border border-line p-4">
        <h2 className="font-semibold">Daily rhythm</h2>
        <p className="mb-4 text-xs text-muted">Select a day to see its workouts. Darker tiles mean more {label}.</p>
        <div className="overflow-x-auto pb-2">
          <div
            className="grid grid-flow-col grid-rows-7 gap-1"
            style={{
              gridTemplateColumns: `repeat(${Math.ceil((length + offset) / 7)}, minmax(16px, 1fr))`,
              minWidth: Math.ceil((length + offset) / 7) * 20,
            }}
          >
            {Array.from({ length: offset }, (_, i) => (
              <span key={`pad-${i}`} />
            ))}
            {data.days.map((d) => (
              <button
                key={d.day}
                type="button"
                aria-label={`${d.day}: ${number(d[metric])} ${label}`}
                aria-pressed={activeDay === d.day}
                title={`${d.day}: ${number(d[metric])} ${label}`}
                onClick={() => setSelectedDay(d.day)}
                className={`h-5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-accent ${activeDay === d.day ? 'ring-2 ring-fg' : ''} ${d[metric] === 0 ? 'bg-hover' : d[metric] / peak < 0.34 ? 'bg-accent/30' : d[metric] / peak < 0.67 ? 'bg-accent/60' : 'bg-accent'}`}
              />
            ))}
          </div>
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted">
          <span>{shortDay(data.days[0].day)}</span>
          <span>Rows: Monday–Sunday</span>
          <span>{shortDay(end)}</span>
        </div>
        <div className="mt-4 border-t border-line pt-3" aria-live="polite">
          <h3 className="mb-2 font-medium">{shortDay(activeDay)}</h3>
          {details.length ? (
            details.map((log) => (
              <p key={log.id} className="text-xs text-muted">
                {log.name} · {log.sets} × {log.amount} {log.unit}
              </p>
            ))
          ) : (
            <p className="text-xs text-muted">No workouts logged for this day.</p>
          )}
        </div>
      </section>
      <section className="rounded-xl border border-line p-4">
        <h2 className="font-semibold">Weekly {metric === 'volume' ? `volume (${unit || 'no unit'})` : metric}</h2>
        <p className="mb-4 text-xs text-muted">Seven-day totals, from {shortDay(data.days[0].day)} to today.</p>
        <div
          className="flex h-40 items-end gap-1.5"
          role="img"
          aria-label={`Weekly ${label} bar chart; exact values in the table below`}
        >
          {weeks.map((week) => (
            <div
              key={week.start}
              className="flex h-full min-w-0 flex-1 items-end"
              title={`${week.start} to ${week.end}: ${number(week.value)} ${label}`}
            >
              <div
                className="w-full rounded-t bg-accent/70"
                style={{ height: `${(week.value / weeklyPeak) * 100}%`, minHeight: week.value ? 3 : 0 }}
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted">
          <span>{shortDay(weeks[0].start)}</span>
          <span>{shortDay(weeks.at(-1)!.end)}</span>
        </div>
        <details className="mt-4 text-xs">
          <summary className="cursor-pointer text-muted">View weekly values</summary>
          <table className="mt-2 w-full text-left">
            <thead>
              <tr>
                <th className="py-2">Period</th>
                <th>{label}</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week.start} className="border-t border-line">
                  <td className="py-2">
                    {shortDay(week.start)} – {shortDay(week.end)}
                  </td>
                  <td>{number(week.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
      <section className="rounded-xl border border-line p-4">
        <h2 className="font-semibold">Exercise balance</h2>
        <p className="mb-4 text-xs text-muted">Share of {label} in this period.</p>
        <div className="space-y-3">
          {[...names].map(([id, name]) => {
            const entries = data.selected.filter((log) => log.workoutId === id)
            const value = entries.reduce(
              (sum, log) => sum + (metric === 'sessions' ? 1 : metric === 'sets' ? log.sets : log.sets * log.amount),
              0,
            )
            return value > 0 ? (
              <div key={id}>
                <div className="mb-1 flex justify-between gap-3 text-xs">
                  <span className="truncate">{name}</span>
                  <span className="shrink-0">
                    {number(value)} {label}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-hover">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(value / total) * 100}%` }} />
                </div>
              </div>
            ) : null
          })}
          {!data.selected.length && <p className="text-xs text-muted">Your exercise mix will appear here.</p>}
        </div>
      </section>
    </div>
  )
}
