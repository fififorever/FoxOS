import { useState } from 'react'
import type { CheckIn } from '@shared/care/models'
import { cn } from '@/lib/format'
import { Segmented } from '@/shell/ui/controls'
import {
  dayState,
  lastDays,
  MAX_SCORE,
  MOOD_WORDS,
  NEGLECT_SCORE,
  plottedScore,
  prettyDay,
  rangeStats,
  type DayState,
} from './wellbeing'

// Each day plots the composite wellbeing score. Three states, not two: a blank day
// (never prompted) and a neglected day (reminder delivered, never answered) look
// different. Neglect plots at 0, below "awful", in a drained grey rather than red:
// a missing check-in is an absence of data, not a report of a terrible day.

const RANGES = ['7', '30', '90'] as const
/** Semantic colours for level 1..5; index 0 = no check-in. */
export const MOOD_COLORS = ['', '#ef4444', '#f59e0b', '#fcd34d', '#34d399', '#059669']
export const NEGLECT_COLOR = '#94a3b8'

function cellStyle(state: DayState) {
  if (state.kind === 'logged') return { background: MOOD_COLORS[state.level] }
  if (state.kind === 'neglect') return { background: NEGLECT_COLOR }
  return undefined
}

function describe(day: string, state: DayState): string {
  if (state.kind === 'logged') return `${prettyDay(day)}: feeling ${MOOD_WORDS[state.level]}`
  if (state.kind === 'neglect') return `${prettyDay(day)}: check-in missed`
  return `${prettyDay(day)}: no check-in`
}

function Sparkline({ days, states }: { days: string[]; states: DayState[] }) {
  const width = 600
  const height = 110
  const pad = 6
  const stepX = days.length > 1 ? (width - pad * 2) / (days.length - 1) : 0
  const y = (score: number) => pad + (height - pad * 2) * (1 - score / MAX_SCORE)
  const points = days
    .map((day, index) => ({ day, index, state: states[index] }))
    .filter((p) => p.state.kind !== 'none')
    .map((p) => ({
      x: pad + p.index * stepX,
      y: y(plottedScore(p.state) ?? NEGLECT_SCORE),
      state: p.state,
      day: p.day,
    }))
  if (points.length === 0)
    return (
      <p className="py-8 text-center text-[0.84rem] text-faint">
        No check-ins in this range yet. Your trend will appear here.
      </p>
    )
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-28 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label="Wellbeing trend"
    >
      {/* "okay" is level 3 on the 0..5 scale */}
      <line
        x1={pad}
        x2={width - pad}
        y1={y(3)}
        y2={y(3)}
        stroke="var(--fx-line-strong)"
        strokeDasharray="3 4"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={pad}
        x2={width - pad}
        y1={y(0)}
        y2={y(0)}
        stroke="var(--fx-line)"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      {points.length > 1 && (
        <path
          d={path}
          fill="none"
          stroke="var(--fx-accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      {points.map((p) => (
        <circle
          key={p.day}
          cx={p.x}
          cy={p.y}
          r="3.5"
          fill={p.state.kind === 'neglect' ? NEGLECT_COLOR : 'var(--fx-accent)'}
        >
          <title>{describe(p.day, p.state)}</title>
        </circle>
      ))}
    </svg>
  )
}

function Stat({ value, label, quiet }: { value: string; label: string; quiet?: boolean }) {
  return (
    <div>
      <p className={cn('text-[1.15rem] font-semibold tabular-nums', quiet && 'text-muted')}>{value}</p>
      <p className="text-[0.68rem] font-medium tracking-wide text-faint uppercase">{label}</p>
    </div>
  )
}

export function MoodTrend({
  checkIns,
  neglectedDays,
  timezone,
}: {
  checkIns: CheckIn[]
  neglectedDays: string[]
  timezone: string
}) {
  const [range, setRange] = useState<(typeof RANGES)[number]>('30')
  const byDay = new Map(checkIns.map((c) => [c.day, c]))
  const neglected = new Set(neglectedDays)
  const days = lastDays(Number(range), timezone)
  const states = days.map((day) => dayState(day, byDay, neglected))
  const stats = rangeStats(states)
  // Heatmap: 12 weeks, padded so the 7-row column grid starts on Sunday.
  const heatmapDays = lastDays(84, timezone)
  const firstWeekday = new Date(`${heatmapDays[0]}T12:00:00`).getDay()

  return (
    <div className="rounded-xl border border-line bg-hover/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[0.88rem] font-semibold">Wellbeing trend</h3>
        <Segmented value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: `${r}d` }))} />
      </div>
      <div className="mb-3 grid grid-cols-3 gap-3">
        <Stat value={`${stats.logged}`} label={`of ${range} logged`} />
        <Stat value={`${stats.missed}`} label="missed" quiet={stats.missed > 0} />
        <Stat value={stats.average === null ? '-' : stats.average.toFixed(1)} label="avg of 5" />
      </div>
      <Sparkline days={days} states={states} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[0.74rem] font-semibold text-faint">Last 12 weeks</h4>
        <div className="flex items-center gap-3 text-[0.72rem] text-faint">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: NEGLECT_COLOR }} />
            Missed
          </span>
          <span className="flex items-center gap-1">
            Low
            {MOOD_COLORS.slice(1).map((c) => (
              <span key={c} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />
            ))}
            High
          </span>
        </div>
      </div>
      <div className="mt-2 overflow-x-auto">
        <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
          {Array.from({ length: firstWeekday }, (_, i) => (
            <span key={`pad-${i}`} className="h-3 w-3" />
          ))}
          {heatmapDays.map((day) => {
            const state = dayState(day, byDay, neglected)
            return (
              <span
                key={day}
                title={describe(day, state)}
                className={cn('h-3 w-3 rounded-[3px]', state.kind === 'none' && 'bg-line-strong')}
                style={cellStyle(state)}
              />
            )
          })}
        </div>
      </div>
      <p className="mt-3 text-[0.72rem] text-faint">
        Wellbeing combines mood with sleep, energy and anxiety (inverted) when you log them. Missed days are reminders
        that reached you with no check-in; they never count toward the average.
      </p>
    </div>
  )
}
