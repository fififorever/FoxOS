import { useState, type ReactNode } from 'react'
import { Activity, Clock3, Flame, LayoutGrid, TrendingUp } from 'lucide-react'
import { APP_CATALOG } from '@shared/apps'
import { INSIGHT_PERIODS, type ActivityInsight, type InsightPeriod } from '@shared/adminInsights'
import { cn } from '@/lib/format'
import { Select, TextInput } from '@/shell/ui/controls'

export const number = (n: number) => n.toLocaleString()
export function activeTime(ms: number): string {
  if (ms === 0) return '0m'
  if (ms < 60_000) return '<1m'
  const minutes = Math.floor(ms / 60_000)
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}
export const timestamp = (at: number | null) =>
  at === null
    ? 'Not recorded'
    : new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const shortDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function PeriodSelect({ days, onChange }: { days: InsightPeriod; onChange: (days: InsightPeriod) => void }) {
  return (
    <Select
      aria-label="Insight period"
      value={days}
      onChange={(e) => onChange(Number(e.target.value) as InsightPeriod)}
    >
      {INSIGHT_PERIODS.map((period) => (
        <option key={period} value={period}>
          Last {period} days
        </option>
      ))}
    </Select>
  )
}

export function Metric({ label, value, hint, icon }: { label: string; value: string; hint: string; icon?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-hover/30 p-3.5">
      <div className="flex items-center justify-between gap-2 text-[0.75rem] text-muted">
        {label}
        <span className="text-accent">{icon}</span>
      </div>
      <div className="mt-2 truncate text-[1.6rem] leading-tight font-semibold tracking-tight tabular-nums">{value}</div>
      <p className="mt-1 text-[0.72rem] text-faint">{hint}</p>
    </div>
  )
}

export function InsightCard({
  title,
  hint,
  children,
  action,
}: {
  title: string
  hint?: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface/30 p-4">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[0.9rem] font-semibold">{title}</h3>
          {hint && <p className="mt-0.5 text-[0.74rem] text-faint">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function comparison(current: number, previous: number) {
  if (!previous) return current ? 'No activity in prior period' : 'No activity in either period'
  const change = ((current - previous) / previous) * 100
  return `${change > 0 ? '+' : ''}${Math.round(change)}% vs. prior period`
}

export function ActivityMetrics({ data, days }: { data: ActivityInsight; days: number }) {
  return (
    <div className="@container/metrics">
      <div className="grid grid-cols-2 gap-3 @min-2xl/metrics:grid-cols-4">
        <Metric
          label="Active time"
          value={activeTime(data.totals.activeMs)}
          hint={comparison(data.totals.activeMs, data.previous.activeMs)}
          icon={<Clock3 size={16} />}
        />
        <Metric
          label="App opens"
          value={number(data.totals.opens)}
          hint={comparison(data.totals.opens, data.previous.opens)}
          icon={<TrendingUp size={16} />}
        />
        <Metric
          label="Active days"
          value={`${data.totals.activeDays} / ${days}`}
          hint={`${Math.round((data.totals.activeDays / days) * 100)}% of days with activity`}
          icon={<Activity size={16} />}
        />
        <Metric
          label="Apps explored"
          value={number(data.totals.appsUsed)}
          hint={`${Object.keys(APP_CATALOG).length} installed apps`}
          icon={<LayoutGrid size={16} />}
        />
      </div>
    </div>
  )
}

export function ActivityChart({
  data,
  dailyActive,
}: {
  data: ActivityInsight
  dailyActive?: { day: string; users: number }[]
}) {
  const [metric, setMetric] = useState('time')
  const [selected, setSelected] = useState<string | null>(null)
  const values = data.daily.map((d, i) =>
    metric === 'opens' ? d.opens : metric === 'users' ? (dailyActive?.[i]?.users ?? 0) : d.activeMs,
  )
  const max = Math.max(1, ...values)
  const chosenIndex = data.daily.findIndex((d) => d.day === selected)
  const index = chosenIndex >= 0 ? chosenIndex : data.daily.length - 1
  const valueLabel = (value: number) =>
    metric === 'time' ? activeTime(value) : `${number(value)} ${metric === 'users' ? 'active accounts' : 'opens'}`
  return (
    <InsightCard
      title="Daily activity"
      hint="UTC calendar days · select a bar for details"
      action={
        <Select aria-label="Chart metric" value={metric} onChange={(e) => setMetric(e.target.value)}>
          <option value="time">Active time</option>
          <option value="opens">App opens</option>
          {dailyActive && <option value="users">Active accounts</option>}
        </Select>
      }
    >
      <div className="mb-2 flex justify-between text-[0.73rem] text-muted">
        <span>{shortDay(data.daily[index].day)}</span>
        <span className="font-medium text-fg tabular-nums">{valueLabel(values[index])}</span>
      </div>
      <div
        className="flex h-28 items-end gap-[3px] border-b border-line"
        role="group"
        aria-label="Daily activity chart"
      >
        {data.daily.map((d, i) => (
          <button
            key={d.day}
            type="button"
            aria-label={`${d.day}: ${valueLabel(values[i])}`}
            aria-pressed={d.day === selected}
            title={`${d.day}: ${valueLabel(values[i])}`}
            onClick={() => setSelected(d.day)}
            className="group flex h-full min-w-0 flex-1 items-end rounded-t outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span
              className={cn(
                'w-full rounded-t transition group-hover:opacity-100',
                values[i] ? 'bg-accent/65' : 'bg-hover',
                d.day === selected && 'bg-accent',
              )}
              style={{ height: `${Math.max(3, (values[i] / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[0.68rem] text-faint">
        <span>{shortDay(data.daily[0].day)}</span>
        <span>{shortDay(data.daily.at(-1)!.day)}</span>
      </div>
    </InsightCard>
  )
}

export function AppUsage({ data }: { data: ActivityInsight }) {
  const [sort, setSort] = useState('time')
  const [query, setQuery] = useState('')
  const apps = data.apps
    .filter((a) => APP_CATALOG[a.appId].name.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) =>
      sort === 'opens' ? b.opens - a.opens : sort === 'recent' ? b.lastAt - a.lastAt : b.activeMs - a.activeMs,
    )
  const max = Math.max(1, ...apps.map((a) => (sort === 'opens' ? a.opens : a.activeMs)))
  return (
    <InsightCard
      title="Per-app activity"
      hint="Foreground use across this period"
      action={
        <Select aria-label="Sort app activity" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="time">Most active time</option>
          <option value="opens">Most opens</option>
          <option value="recent">Recently used</option>
        </Select>
      }
    >
      {data.apps.length > 5 && (
        <TextInput
          className="mb-3"
          aria-label="Search app activity"
          placeholder="Find an app"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {!apps.length ? (
        <p className="py-6 text-center text-[0.82rem] text-faint">
          {query ? 'No apps match this search.' : 'App activity will appear after users open apps.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[0.78rem]">
            <thead className="text-[0.67rem] text-faint">
              <tr>
                <th className="pb-3 font-medium">App</th>
                <th className="px-3 pb-3 text-right font-medium">Time</th>
                <th className="px-3 pb-3 text-right font-medium">Opens</th>
                <th className="pb-3 text-right font-medium">Days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {apps.map((app) => (
                <tr key={app.appId} title={`Last used ${timestamp(app.lastAt)}`}>
                  <td className="min-w-28 py-3">
                    <div className="font-medium">{APP_CATALOG[app.appId].name}</div>
                    <div className="mt-1.5 h-1 max-w-52 rounded bg-hover">
                      <div
                        className="h-1 rounded bg-accent/65"
                        style={{
                          width: `${Math.max(2, ((sort === 'opens' ? app.opens : app.activeMs) / max) * 100)}%`,
                        }}
                      />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                    {activeTime(app.activeMs)}
                    <span className="mt-0.5 block text-[0.65rem] text-faint">
                      {data.totals.activeMs ? Math.round((app.activeMs / data.totals.activeMs) * 100) : 0}%
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{number(app.opens)}</td>
                  <td className="py-3 text-right tabular-nums">{app.activeDays}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </InsightCard>
  )
}

export function UsagePatterns({ data }: { data: ActivityInsight }) {
  const max = Math.max(1, ...data.hours)
  const peak = data.hours.indexOf(Math.max(...data.hours))
  const favorite = data.apps[0]
  return (
    <InsightCard title="Usage patterns" hint="Active time by hour · UTC">
      <div className="flex h-16 items-end gap-1" aria-label="Hourly active time">
        {data.hours.map((ms, hour) => (
          <div
            key={hour}
            title={`${String(hour).padStart(2, '0')}:00 UTC · ${activeTime(ms)}`}
            className="flex h-full flex-1 items-end"
          >
            <div
              className={cn('w-full rounded-t', ms ? 'bg-accent/55' : 'bg-hover')}
              style={{ height: `${Math.max(4, (ms / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.65rem] text-faint">
        <span>00:00</span>
        <span>12:00</span>
        <span>23:00</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 text-[0.78rem]">
        <div>
          <p className="text-[0.68rem] text-faint">Peak hour</p>
          <p className="mt-1 font-medium">
            {data.totals.activeMs ? `${String(peak).padStart(2, '0')}:00 UTC` : 'Awaiting activity'}
          </p>
        </div>
        <div>
          <p className="text-[0.68rem] text-faint">Most used app</p>
          <p className="mt-1 font-medium">{favorite ? APP_CATALOG[favorite.appId].name : 'Awaiting activity'}</p>
        </div>
        <div>
          <p className="text-[0.68rem] text-faint">Current streak</p>
          <p className="mt-1 flex items-center gap-1 font-medium">
            <Flame size={13} className="text-accent" />
            {data.currentStreak} days
          </p>
        </div>
        <div>
          <p className="text-[0.68rem] text-faint">Longest streak in period</p>
          <p className="mt-1 font-medium">{data.longestStreak} days</p>
        </div>
      </div>
    </InsightCard>
  )
}

export function MeasurementNote() {
  return (
    <p className="text-[0.72rem] leading-relaxed text-faint">
      Activity starts when this version is installed; earlier use is not reconstructed. Opens include new and restored
      windows. Active time is approximate: only a focused app in a visible browser, pausing after 60 seconds without
      input. Reports arrive about every 30 seconds; simultaneous devices can add time. History is retained for 180 days.
      Today is partial, so period comparisons are provisional.
    </p>
  )
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row
        .map(
          (cell) =>
            `"${String(cell)
              .replace(/^[=+@-]/, "'$&")
              .replaceAll('"', '""')}"`,
        )
        .join(','),
    )
    .join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
