import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Info, PartyPopper } from 'lucide-react'
import { useRecords } from '@/os/personal/recordStore'
import { codeMuseumStore, devActivityStore, devNoteStore, projectStore, snippetStore } from '@/os/personal/stores'
import { MONTHS, WEEKDAYS } from '@/os/personal/stats'
import { formatDay, fromDateString } from '@/lib/dates'
import { EmptyState, Select } from '@/shell/ui/controls'
import { languageLabel } from './shared'
import { getGitStatus } from './gitea'
import { ACTIVITY_SOURCES, type DevActivityRecord } from './sources'

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl bg-hover p-4 ring-1 ring-line">
      <div className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{label}</div>
      <div className="mt-1 text-[1.6rem] leading-tight font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-[0.74rem] text-faint">{hint}</div>}
    </div>
  )
}

export function WrappedSection() {
  const activity = useRecords(devActivityStore)
  const snippets = useRecords(snippetStore)
  const museum = useRecords(codeMuseumStore)
  const notes = useRecords(devNoteStore)
  useRecords(projectStore)

  const [sourceYears, setSourceYears] = useState<number[]>([])
  const [gitHost, setGitHost] = useState<string | null>(null)
  useEffect(() => {
    void Promise.all(ACTIVITY_SOURCES.map((s) => s.years?.() ?? [])).then((all) => setSourceYears(all.flat()))
    void getGitStatus().then((status) => setGitHost(status?.available ? status.host : null))
  }, [])

  const years = useMemo(() => {
    const set = new Set<number>(sourceYears)
    for (const a of activity) set.add(Number(a.date.slice(0, 4)))
    for (const r of [...snippets, ...museum, ...notes]) set.add(new Date(r.created).getFullYear())
    return [...set].filter(Boolean).sort((a, b) => b - a)
  }, [activity, snippets, museum, notes, sourceYears])

  const [year, setYear] = useState<number | null>(null)
  const current = year ?? years[0] ?? null
  const [records, setRecords] = useState<DevActivityRecord[]>([])

  useEffect(() => {
    if (current === null) return
    // A source that fails (Gitea unreachable) shouldn't hide the others.
    void Promise.all(ACTIVITY_SOURCES.filter((s) => s.available).map((s) => s.activity(current).catch(() => []))).then(
      (all) => setRecords(all.flat()),
    )
  }, [current, activity])

  const stats = useMemo(() => {
    if (current === null) return null
    const inYear = (t: number) => new Date(t).getFullYear() === current
    const projects = new Set(records.map((r) => r.projectId).filter((id): id is string => !!id))
    // Repos that aren't linked from a FoxOS project still count as projects, under their repo name.
    const repos = new Set(records.filter((r) => !r.projectId && r.repo).map((r) => r.repo!))
    const commits = records.reduce((sum, r) => sum + r.commits, 0)
    // Language share is weighted by commits; when no commits were logged, by number of entries.
    const weight = (r: DevActivityRecord) => (commits > 0 ? r.commits : 1)
    const byLanguage = new Map<string, number>()
    for (const r of records)
      byLanguage.set(languageLabel(r.language), (byLanguage.get(languageLabel(r.language)) ?? 0) + weight(r))
    const total = [...byLanguage.values()].reduce((a, b) => a + b, 0)
    const languages = [...byLanguage]
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name, share: total ? value / total : 0 }))
    const months = Array(12).fill(0)
    const days = new Map<string, number>()
    const weekdays = Array(7).fill(0)
    for (const r of records) {
      months[Number(r.date.slice(5, 7)) - 1] += weight(r)
      days.set(r.date, (days.get(r.date) ?? 0) + weight(r))
      weekdays[fromDateString(r.date).getDay()] += weight(r)
    }
    const maxMonth = Math.max(...months)
    const busiest = [...days].sort((a, b) => b[1] - a[1])[0]
    const maxWeekday = Math.max(...weekdays)
    return {
      projects: [...([...projects].map((id) => projectStore.get(id)?.name).filter(Boolean) as string[]), ...repos],
      commits,
      entries: records.length,
      activeDays: days.size,
      languages,
      months,
      mostActiveMonth: maxMonth > 0 ? MONTHS[months.indexOf(maxMonth)] : null,
      busiestDay: busiest ? { date: busiest[0], value: busiest[1] } : null,
      favoriteWeekday: maxWeekday > 0 ? WEEKDAYS[weekdays.indexOf(maxWeekday)] : null,
      snippets: snippets.filter((s) => inYear(s.created)).length,
      museum: museum.filter((m) => inYear(m.created)).length,
      journal: notes.filter((n) => n.kind === 'journal' && inYear(n.created)).length,
      architecture: notes.filter((n) => n.kind === 'architecture' && inYear(n.created)).length,
    }
  }, [records, current, snippets, museum, notes])

  if (current === null || !stats) {
    return (
      <div className="flex-1">
        <EmptyState
          icon={<PartyPopper size={30} />}
          title="Nothing to wrap yet"
          hint="Log development activity, save snippets or write in the developer journal, and your year in code appears here."
        />
      </div>
    )
  }

  const peakMonth = Math.max(1, ...stats.months)

  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-5 p-6">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[0.78rem] font-semibold tracking-widest text-accent uppercase">Year in Review</div>
            <div className="text-[2.6rem] leading-none font-bold tabular-nums">{current}</div>
          </div>
          {years.length > 1 && (
            <Select value={current} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-accent/10 px-3 py-2 text-[0.8rem] text-fg ring-1 ring-accent/30">
          <Info size={14} className="mt-0.5 shrink-0 text-accent" />
          {gitHost
            ? `Based on commits you pushed to ${gitHost} and activity you logged in FoxOS.`
            : 'Based on activity you logged in FoxOS. Git stats appear once the server has a Gitea token.'}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Stat
            label="Projects worked on"
            value={stats.projects.length}
            hint={stats.projects.slice(0, 3).join(', ') || 'No projects linked'}
          />
          <Stat
            label="Commits"
            value={stats.commits}
            hint={`on ${stats.activeDays} active day${stats.activeDays === 1 ? '' : 's'}`}
          />
          <Stat
            label="Most active month"
            value={stats.mostActiveMonth ?? '-'}
            hint={stats.favoriteWeekday ? `Favorite day: ${stats.favoriteWeekday}` : undefined}
          />
        </div>

        {stats.languages.length > 0 && (
          <section className="rounded-2xl p-4 ring-1 ring-line">
            <div className="mb-3 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">
              Languages {stats.commits > 0 ? '(by commits)' : '(by sessions)'}
            </div>
            <div className="space-y-2">
              {stats.languages.map((l) => (
                <div key={l.name} className="grid grid-cols-[110px_1fr_48px] items-center gap-3 text-[0.84rem]">
                  <span>{l.name}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-hover">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${l.share * 100}%` }} />
                  </div>
                  <span className="text-right text-muted tabular-nums">{Math.round(l.share * 100)}%</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {stats.entries > 0 && (
          <section className="rounded-2xl p-4 ring-1 ring-line">
            <div className="mb-3 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Month by month</div>
            <div className="flex h-28 items-end gap-1.5">
              {stats.months.map((value, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${MONTHS[i]}: ${value}`}>
                  <div
                    className="w-full rounded-t bg-accent/80"
                    style={{ height: `${(value / peakMonth) * 88}px`, minHeight: value ? 3 : 0 }}
                  />
                  <span className="text-[0.64rem] text-faint">{MONTHS[i].slice(0, 1)}</span>
                </div>
              ))}
            </div>
            {stats.busiestDay && (
              <div className="mt-3 text-[0.8rem] text-muted">
                Busiest day: <span className="text-fg">{formatDay(stats.busiestDay.date)}</span> (
                {stats.busiestDay.value} {stats.commits > 0 ? 'commits' : 'sessions'})
              </div>
            )}
          </section>
        )}

        <div className="grid grid-cols-4 gap-3">
          <Stat label="Snippets saved" value={stats.snippets} />
          <Stat label="Collection entries" value={stats.museum} />
          <Stat label="Journal entries" value={stats.journal} />
          <Stat label="Architecture docs" value={stats.architecture} />
        </div>
      </div>
    </div>
  )
}
