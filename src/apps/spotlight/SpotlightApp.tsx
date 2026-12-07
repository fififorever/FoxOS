import { useMemo, type ReactNode } from 'react'
import { canUseApp } from '@/os/auth'
import { ArrowRight, Hourglass, Lightbulb, Loader2 } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import { launchApp } from '@/os/launch'
import { ideaTitle, openRecord, RECORD_KINDS } from '@/os/personal/links'
import { projectLastActivity, PROJECT_STATUS_LABELS } from '@/os/personal/services'
import { collectActivity, onThisDay } from '@/os/personal/stats'
import { capsuleStore, ideaStore, memoryStore, projectStore, routineStore } from '@/os/personal/stores'
import { checkInStore } from '@/os/care/stores'
import { careToday } from '@/os/care/services'
import { useSettings } from '@/os/settings/store'
import { useWindowTitle } from '@/os/windows/context'
import { recentApps } from '@/os/windows/store'
import { formatDay, relativeDay, toDateString, today } from '@/lib/dates'
import { cn } from '@/lib/format'
import { FoxLogo } from '@/shell/FoxLogo'
import { AppIcon } from '@/shell/ui/AppIcon'
import { routineProgress } from '../routines/progress'
import { usePersonalData } from '../stats/usePersonalData'
import { TodayCare } from './TodayCare'

function greeting(hour: number) {
  if (hour < 5) return 'Good night'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function relativeTime(at: number) {
  const minutes = Math.round((Date.now() - at) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`
  return relativeDay(toDateString(at))
}

/** A titled block in the editorial column. Shows a quiet hint instead of content when empty. */
function Section({
  title,
  link,
  hint,
  children,
}: {
  title: string
  link?: { label: string; onClick: () => void }
  hint?: string
  children?: ReactNode
}) {
  return (
    <section className="border-t border-line py-5">
      <div className="mb-2.5 flex items-baseline justify-between">
        <h3 className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{title}</h3>
        {link && (
          <button
            type="button"
            onClick={link.onClick}
            className="flex items-center gap-1 text-[0.76rem] text-muted hover:text-accent"
          >
            {link.label} <ArrowRight size={12} />
          </button>
        )}
      </div>
      {children ?? <p className="text-[0.84rem] text-faint">{hint}</p>}
    </section>
  )
}

function Row({
  icon,
  title,
  meta,
  onClick,
}: {
  icon: ReactNode
  title: ReactNode
  meta?: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-hover text-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-[0.88rem]">{title}</span>
      {meta && <span className="shrink-0 text-[0.74rem] text-faint">{meta}</span>}
    </button>
  )
}

/** Stable pick for the day, so "Remember" doesn't change every time the view re-renders. */
function dailyPick<T>(items: T[]): T | undefined {
  if (items.length === 0) return undefined
  const seed = today()
    .split('')
    .reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7)
  return items[seed % items.length]
}

export function SpotlightApp() {
  useWindowTitle('Overview')
  const [ready, version] = usePersonalData()
  const userName = useSettings((s) => s.settings.userName)

  const view = useMemo(() => {
    if (!ready) return null
    const now = Date.now()
    const day = today()

    const continuing = projectStore
      .getState()
      .items.filter((p) => p.status === 'active')
      .map((p) => ({ project: p, last: projectLastActivity(p), next: p.tasks.find((t) => !t.done) }))
      .sort((a, b) => b.last - a.last)
      .slice(0, 4)

    const seen = new Set<string>()
    const recent = collectActivity()
      .filter((e) => {
        const key = `${e.kind}:${e.id}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 8)

    const anniversaries = onThisDay(day)
    const older = memoryStore.getState().items.filter((m) => m.date < day)
    const remember = anniversaries.length
      ? { memory: dailyPick(anniversaries)!, onThisDay: true }
      : older.length
        ? { memory: dailyPick(older)!, onThisDay: false }
        : null

    const inbox = ideaStore
      .getState()
      .items.filter((i) => i.status === 'inbox' && !i.archived)
      .sort((a, b) => b.created - a.created)

    const capsules = capsuleStore.getState().items
    const available = capsules.filter((c) => c.unlockAt <= now && !c.openedAt)
    const nextLocked = capsules.filter((c) => c.unlockAt > now).sort((a, b) => a.unlockAt - b.unlockAt)[0]

    const routines = [...routineStore.getState().items]
      .sort((a, b) => a.order - b.order)
      .filter((r) => routineProgress(r).total > 0)
    const checkIn = checkInStore.get(careToday())

    return { continuing, recent, remember, inbox, available, nextLocked, routines, checkIn }
  }, [ready, version])

  if (!view) {
    return (
      <div className="flex h-full items-center justify-center text-faint">
        <Loader2 size={20} className="animate-spin" />
      </div>
    )
  }

  const now = new Date()
  const apps = recentApps()
    .filter((id) => id !== 'home' && getApp(id) && !getApp(id)!.hidden && canUseApp(id))
    .slice(0, 6)

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl px-8 py-8">
        <div className="flex items-center gap-3 text-accent">
          <FoxLogo size={22} />
          <span className="text-[0.8rem] font-medium tracking-wide text-faint uppercase">{formatDay(today())}</span>
        </div>
        <h1 className="mt-2 text-[2rem] leading-tight font-semibold">
          {greeting(now.getHours())}, {userName}.
        </h1>

        {apps.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1">
            {apps.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => launchApp(id)}
                className="flex items-center gap-2 rounded-lg py-1 pr-3 pl-1 text-[0.82rem] text-muted hover:bg-hover hover:text-fg"
              >
                <AppIcon appId={id} size={22} />
                {getApp(id)!.name}
              </button>
            ))}
          </div>
        )}

        <div className="mt-6">
          <TodayCare />

          <Section
            title="Continue"
            link={{ label: 'Projects', onClick: () => launchApp('projects') }}
            hint="No active projects. Mark a project as Active and it will show up here."
          >
            {view.continuing.length > 0 && (
              <div className="space-y-3">
                {view.continuing.map(({ project, last, next }) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => openRecord({ kind: 'project', id: project.id })}
                    className="group block w-full text-left"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[1.05rem] font-semibold group-hover:text-accent">{project.name}</span>
                      <span className="shrink-0 text-[0.74rem] text-faint">touched {relativeTime(last)}</span>
                    </div>
                    <div className="truncate text-[0.82rem] text-muted">
                      {next ? `Next: ${next.text}` : project.description || PROJECT_STATUS_LABELS[project.status]}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Section>

          <Section title="Recent" hint="Nothing yet. What you write and make in FoxOS appears here.">
            {view.recent.length > 0 && (
              <div>
                {view.recent.map((event) => {
                  const Icon = RECORD_KINDS[event.kind].icon
                  return (
                    <Row
                      key={`${event.kind}:${event.id}`}
                      icon={<Icon size={14} />}
                      title={event.title}
                      meta={relativeTime(event.at)}
                      onClick={() => openRecord({ kind: event.kind, id: event.id })}
                    />
                  )
                })}
              </div>
            )}
          </Section>

          <Section
            title="Remember"
            link={{ label: 'Memories', onClick: () => launchApp('memories') }}
            hint="Memories you save will resurface here from time to time."
          >
            {view.remember && (
              <button
                type="button"
                onClick={() => launchApp('memories', { id: view.remember!.memory.id })}
                className="group block w-full rounded-xl bg-hover/60 p-4 text-left ring-1 ring-line hover:ring-accent/40"
              >
                <div className="text-[0.74rem] text-faint">
                  {view.remember.onThisDay
                    ? `On this day, ${relativeDay(view.remember.memory.date)}`
                    : `From ${relativeDay(view.remember.memory.date)}`}
                </div>
                <div className="mt-1 text-[1.1rem] font-semibold group-hover:text-accent">
                  "{view.remember.memory.title || 'Untitled memory'}"
                </div>
                {view.remember.memory.description && (
                  <div className="mt-1 line-clamp-2 text-[0.84rem] text-muted">{view.remember.memory.description}</div>
                )}
              </button>
            )}
          </Section>

          <Section
            title="Ideas"
            link={{ label: 'Ideas', onClick: () => launchApp('ideas') }}
            hint="Your idea inbox is empty."
          >
            {view.inbox.length > 0 && (
              <div>
                {view.inbox.slice(0, 4).map((idea) => (
                  <Row
                    key={idea.id}
                    icon={<Lightbulb size={14} />}
                    title={ideaTitle(idea)}
                    meta={relativeTime(idea.created)}
                    onClick={() => openRecord({ kind: 'idea', id: idea.id })}
                  />
                ))}
                {view.inbox.length > 4 && (
                  <div className="mt-1 text-[0.76rem] text-faint">
                    and {view.inbox.length - 4} more waiting in the inbox
                  </div>
                )}
              </div>
            )}
          </Section>

          <Section
            title="Future letters"
            link={{ label: 'Future Letters', onClick: () => launchApp('capsules') }}
            hint="No capsules yet. Write something for your future self."
          >
            {(view.available.length > 0 || view.nextLocked) && (
              <div className="space-y-1">
                {view.available.length > 0 && (
                  <Row
                    icon={<Hourglass size={14} className="text-accent" />}
                    title={`${view.available.length} capsule${view.available.length === 1 ? ' is' : 's are'} ready to open`}
                    onClick={() => openRecord({ kind: 'capsule', id: view.available[0].id })}
                  />
                )}
                {view.nextLocked && (
                  <Row
                    icon={<Hourglass size={14} />}
                    title={`Next: "${view.nextLocked.title || 'Future letter'}"`}
                    meta={`opens ${new Date(view.nextLocked.unlockAt).toLocaleDateString()}`}
                    onClick={() => launchApp('capsules')}
                  />
                )}
              </div>
            )}
          </Section>

          <Section
            title="Routines"
            link={{ label: 'Routines', onClick: () => launchApp('routines') }}
            hint="No routines set up."
          >
            {view.routines.length > 0 && (
              <div className="space-y-2">
                {view.routines.map((routine) => {
                  const { done, total } = routineProgress(routine)
                  return (
                    <button
                      key={routine.id}
                      type="button"
                      onClick={() => launchApp('routines', { id: routine.id })}
                      className="flex w-full items-center gap-3 text-left"
                    >
                      <span className="w-28 truncate text-[0.86rem]">{routine.name}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                        <span
                          className={cn('block h-full rounded-full', done === total ? 'bg-accent' : 'bg-accent/60')}
                          style={{ width: `${(done / total) * 100}%` }}
                        />
                      </span>
                      <span className="w-14 text-right text-[0.74rem] text-faint tabular-nums">
                        {done === total ? 'done' : `${done}/${total}`}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </Section>

          <Section
            title="Wellbeing"
            link={{ label: view.checkIn ? 'Wellbeing' : 'Check in', onClick: () => launchApp('wellbeing') }}
            hint="No check-in today."
          >
            {view.checkIn && (
              <div className="text-[0.92rem]">
                Mood {view.checkIn.mood}/5 today
                {view.checkIn.note && <div className="text-[0.8rem] text-muted">{view.checkIn.note}</div>}
              </div>
            )}
          </Section>
        </div>
      </div>
    </div>
  )
}
