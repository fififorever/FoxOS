import { useMemo, type ReactNode } from 'react'
import { ChartNoAxesColumn, Loader2 } from 'lucide-react'
import {
  collectActivity,
  dailyCounts,
  lifeStats,
  monthCounts,
  MONTHS,
  WEEKDAYS,
  weekdayCounts,
} from '@/os/personal/stats'
import { useWindowTitle } from '@/os/windows/context'
import { addDays, formatDay, fromDateString, today } from '@/lib/dates'
import { cn } from '@/lib/format'
import { EmptyState } from '@/shell/ui/controls'
import { SectionTitle } from '@/shell/ui/personal'
import { usePersonalData } from './usePersonalData'

const fmt = (n: number) => n.toLocaleString()

function Figure({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="py-3">
      <div className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{label}</div>
      <div className="mt-0.5 text-[1.6rem] leading-tight font-semibold tabular-nums">{value}</div>
      {detail && <div className="mt-0.5 text-[0.76rem] text-muted">{detail}</div>}
    </div>
  )
}

/** Single-series column chart: thin rounded bars, the peak emphasized, values on hover. */
function Columns({ labels, values, unit }: { labels: string[]; values: number[]; unit: string }) {
  const max = Math.max(...values, 1)
  const peak = values.indexOf(Math.max(...values))
  return (
    <div>
      <div className="flex h-28 items-end gap-[2px]">
        {values.map((v, i) => (
          <div
            key={labels[i]}
            className="group relative flex h-full flex-1 items-end"
            title={`${labels[i]}: ${fmt(v)} ${unit}`}
          >
            <div
              className={cn(
                'w-full rounded-t-[4px] transition',
                i === peak && v > 0 ? 'bg-accent' : 'bg-accent/35 group-hover:bg-accent/60',
              )}
              style={{ height: v === 0 ? 2 : `${(v / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[2px]">
        {labels.map((l) => (
          <span key={l} className="flex-1 truncate text-center text-[0.68rem] text-faint">
            {l.slice(0, 3)}
          </span>
        ))}
      </div>
    </div>
  )
}

const HEAT_WEEKS = 26

function Heatmap({ counts }: { counts: Map<string, number> }) {
  // Columns are weeks (Monday first), ending with the current week.
  const end = today()
  const endWeekday = (fromDateString(end).getDay() + 6) % 7
  const start = addDays(end, -(HEAT_WEEKS - 1) * 7 - endWeekday)
  const days = Array.from({ length: HEAT_WEEKS * 7 }, (_, i) => addDays(start, i))
  const level = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4)
  const shades = ['bg-hover', 'bg-accent/25', 'bg-accent/50', 'bg-accent/75', 'bg-accent']
  const total = days.reduce((sum, d) => sum + (counts.get(d) ?? 0), 0)

  return (
    <div>
      <div
        className="grid grid-flow-col gap-[2px]"
        style={{
          gridTemplateRows: 'repeat(7, minmax(0, 1fr))',
          gridTemplateColumns: `repeat(${HEAT_WEEKS}, minmax(0, 1fr))`,
        }}
      >
        {days.map((day) => {
          const n = counts.get(day) ?? 0
          return (
            <div
              key={day}
              title={`${formatDay(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}: ${n} event${n === 1 ? '' : 's'}`}
              className={cn('aspect-square rounded-[3px]', day > end ? 'invisible' : shades[level(n)])}
            />
          )
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[0.72rem] text-faint">
        <span>{fmt(total)} events in the last 26 weeks</span>
        <span className="flex items-center gap-1">
          Less
          {shades.map((s) => (
            <span key={s} className={cn('h-2.5 w-2.5 rounded-[3px]', s)} />
          ))}
          More
        </span>
      </div>
    </div>
  )
}

export function StatsApp() {
  useWindowTitle('Activity')
  const [ready, version] = usePersonalData()

  const data = useMemo(() => {
    if (!ready) return null
    const events = collectActivity()
    return {
      stats: lifeStats(),
      events,
      weekdays: weekdayCounts(events),
      months: monthCounts(events),
      daily: dailyCounts(events),
    }
  }, [ready, version])

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center text-faint">
        <Loader2 size={20} className="animate-spin" />
      </div>
    )
  }

  const { stats, events } = data
  if (events.length === 0) {
    return (
      <EmptyState
        icon={<ChartNoAxesColumn size={30} />}
        title="Your activity starts here"
        hint="Write a journal entry, capture an idea, or start a project to begin seeing your activity."
      />
    )
  }

  const c = stats.counts
  const p = stats.projectsByStatus
  const devItems = c.snippets + c.codeMuseum + c.devNotes
  // Monday-first weekday chart.
  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0]

  return (
    <div className="h-full overflow-y-auto px-8 py-6">
      <div className="text-[0.76rem] font-semibold tracking-wide text-faint uppercase">Activity</div>
      <h2 className="mt-1 text-[1.5rem] font-semibold">
        {fmt(stats.activeDays)} active day{stats.activeDays === 1 ? '' : 's'} in FoxOS
      </h2>
      {stats.firstActivity && (
        <p className="mt-0.5 text-[0.84rem] text-muted">
          Since{' '}
          {new Date(stats.firstActivity).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      )}

      <div className="mt-6 grid grid-cols-3 gap-x-8 border-y border-line">
        <Figure label="Journal" value={fmt(c.journal)} detail={`${fmt(stats.journalWords)} words written`} />
        <Figure label="Memories" value={fmt(c.memories)} />
        <Figure
          label="Ideas"
          value={fmt(c.ideas)}
          detail={stats.ideasByStatus.inbox ? `${fmt(stats.ideasByStatus.inbox)} still in the inbox` : undefined}
        />
        <Figure
          label="Projects"
          value={fmt(c.projects)}
          detail={
            c.projects
              ? `${fmt(p.active)} active · ${fmt(p.completed)} completed · ${fmt(p.abandoned)} abandoned`
              : undefined
          }
        />
        <Figure label="Notes" value={fmt(c.notes)} />
        <Figure label="Time capsules" value={fmt(c.capsules)} />
        <Figure
          label="Developer"
          value={fmt(devItems)}
          detail={devItems ? `${c.snippets} snippets · ${c.codeMuseum} museum · ${c.devNotes} notes` : undefined}
        />
        <Figure label="Museum exhibits" value={fmt(c.exhibits)} />
        <Figure label="Wellbeing check-ins" value={fmt(c.checkIns)} />
        <Figure
          label="Medications"
          value={fmt(c.medications)}
          detail={c.dosesTaken ? `${fmt(c.dosesTaken)} doses taken` : undefined}
        />
        <Figure label="Appointments" value={fmt(c.appointments)} />
        <Figure
          label="Daily goals"
          value={fmt(c.goals)}
          detail={c.goalEntries ? `${fmt(c.goalEntries)} entries logged` : undefined}
        />
      </div>

      <div className="mt-8 grid grid-cols-2 gap-10">
        <div>
          <SectionTitle>Journal streak</SectionTitle>
          <div className="flex gap-8">
            <Figure label="Current" value={`${stats.streak.current} day${stats.streak.current === 1 ? '' : 's'}`} />
            <Figure label="Longest" value={`${stats.streak.longest} day${stats.streak.longest === 1 ? '' : 's'}`} />
          </div>
          <p className="text-[0.74rem] text-faint">
            A streak is consecutive days with at least one journal entry. Today counts once you write.
          </p>
        </div>
        <div>
          <SectionTitle>Most active</SectionTitle>
          <div className="flex gap-8">
            <Figure label="Day" value={stats.mostActiveWeekday ?? 'Not enough data'} />
            <Figure label="Month" value={stats.mostActiveMonth ?? 'Not enough data'} />
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-10">
        <div>
          <SectionTitle>Activity by weekday</SectionTitle>
          <Columns
            labels={weekdayOrder.map((d) => WEEKDAYS[d])}
            values={weekdayOrder.map((d) => data.weekdays[d])}
            unit="events"
          />
        </div>
        <div>
          <SectionTitle>Activity by month</SectionTitle>
          <Columns labels={MONTHS} values={data.months} unit="events" />
        </div>
      </div>

      <div className="mt-8">
        <SectionTitle>Last 26 weeks</SectionTitle>
        <Heatmap counts={data.daily} />
      </div>

      <p className="mt-8 border-t border-line pt-4 text-[0.74rem] leading-relaxed text-faint">
        Every number here comes from records stored in FoxOS: when things were created or edited, and the activity
        logged on projects. An "event" is one of those moments. FoxOS does not track anything you do outside of it, so
        these stats only describe your life in FoxOS.
      </p>
    </div>
  )
}
