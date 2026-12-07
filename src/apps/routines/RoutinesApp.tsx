import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  Clock3,
  ListChecks,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { kvGet, kvSet } from '@/os/kv'
import type { Routine, RoutineStep } from '@/os/personal/models'
import { useLoaded, useRecords } from '@/os/personal/recordStore'
import { routineStore } from '@/os/personal/stores'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { careToday, useCareSettings } from '@/os/care/services'
import { getZonedParts } from '@shared/care/timezone'
import { launchApp } from '@/os/launch'
import { storage } from '@/os/storage'
import { uid } from '@/lib/id'
import { doneToday, routineProgress } from './progress'
import { cn } from '@/lib/format'
import { Button, IconButton, Segmented, Switch, TextInput } from '@/shell/ui/controls'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const STARTERS = [
  { name: 'Shower', time: '07:30', kind: 'morning' as const, texts: ['Take a shower'] },
  { name: 'Brush teeth · morning', time: '08:00', kind: 'morning' as const, texts: ['Brush teeth for two minutes'] },
  {
    name: 'Brush teeth · evening',
    time: '21:00',
    kind: 'evening' as const,
    texts: ['Brush teeth for two minutes', 'Floss'],
  },
]
const steps = (...texts: string[]): RoutineStep[] => texts.map((text) => ({ id: uid(), text, enabled: true }))

function KindIcon({ kind }: { kind: Routine['kind'] }) {
  return kind === 'morning' ? <Sun size={18} /> : kind === 'evening' ? <Moon size={18} /> : <ListChecks size={18} />
}

function scheduleLabel(routine: Routine) {
  const s = routine.schedule
  if (!s?.time) return 'Anytime'
  const [h, m] = s.time.split(':').map(Number)
  const time = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  return `${time} · ${s.paused ? 'Paused' : s.days.length === 7 ? 'Every day' : s.days.map((d) => DAYS[d]).join(', ') || 'No days selected'}`
}

export function RoutinesApp({ params }: AppProps) {
  const items = useRecords(routineStore)
  const loaded = useLoaded(routineStore)
  const [activeId, setActiveId] = useState<string | null>(typeof params.id === 'string' ? params.id : null)
  const [editing, setEditing] = useState(false)
  const [filter, setFilter] = useState<'today' | 'all'>('today')
  const [now, setNow] = useState(Date.now())
  const settings = useCareSettings((s) => s.settings)
  const active = items.find((r) => r.id === activeId)
  useWindowTitle(active ? `${active.name} · Routines` : 'Routines')

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (typeof params.id === 'string') setActiveId(params.id)
  }, [params.id])
  useEffect(() => {
    if (!loaded || items.length || kvGet('routines.seeded', false)) return
    kvSet('routines.seeded', true)
    routineStore.create({
      name: 'Morning',
      kind: 'morning',
      order: 1,
      steps: steps('Get up', 'Drink water', 'Shower', 'Brush teeth', 'Check calendar'),
    })
    routineStore.create({
      name: 'Evening',
      kind: 'evening',
      order: 2,
      steps: steps('Tidy desk', 'Brush teeth', 'Plan tomorrow', 'Lights out'),
    })
  }, [loaded, items.length])

  const newRoutine = async () => {
    const name = await dialogs.prompt('New routine', { defaultValue: 'New routine', confirmLabel: 'Create' })
    if (!name?.trim()) return
    const routine = routineStore.create({ name: name.trim(), order: Date.now() })
    setActiveId(routine.id)
    setEditing(true)
  }
  const remove = async (routine: Routine) => {
    if (
      !(await dialogs.confirm(`Delete "${routine.name}"?`, {
        message: 'The routine, its schedule and steps will be removed.',
        confirmLabel: 'Delete',
        danger: true,
      }))
    )
      return
    routineStore.remove(routine.id)
    setActiveId(null)
    setEditing(false)
  }
  const weekday = getZonedParts(new Date(now), settings.timezone).weekday
  const todayItems = items.filter((r) => !r.schedule || (!r.schedule.paused && r.schedule.days.includes(weekday)))
  const finished = todayItems.filter((r) => {
    const p = routineProgress(r)
    return p.total > 0 && p.done === p.total
  }).length
  const percent = todayItems.length ? Math.round((finished / todayItems.length) * 100) : 0
  const visible = [...(filter === 'today' ? todayItems : items)].sort(
    (a, b) => (a.schedule?.time || '99:99').localeCompare(b.schedule?.time || '99:99') || a.order - b.order,
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="flex items-center gap-3">
          {active && (
            <IconButton
              aria-label="Back to routines"
              onClick={() => {
                setActiveId(null)
                setEditing(false)
              }}
            >
              <ChevronLeft size={20} />
            </IconButton>
          )}
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <ListChecks size={22} />
          </span>
          <div>
            <h1 className="text-lg font-semibold">Routines</h1>
            <p className="text-xs text-muted">A little care, every day.</p>
          </div>
        </div>
        <Button variant="primary" onClick={() => void newRoutine()}>
          <Plus size={14} /> New routine
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {active ? (
          <div className="mx-auto max-w-3xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-xs text-accent">
                  <KindIcon kind={active.kind} />
                  {active.kind} routine
                </p>
                <h2 className="mt-2 text-2xl font-semibold">{active.name || 'Untitled routine'}</h2>
                <p className="mt-1 text-xs text-muted">{scheduleLabel(active)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!doneToday(active).length}
                  onClick={() => routineStore.update(active.id, { completedOn: null, completedSteps: [] })}
                >
                  <RotateCcw size={13} />
                  Reset today
                </Button>
                <Button variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing(!editing)}>
                  {editing ? <Check size={13} /> : <Pencil size={13} />}
                  {editing ? 'Done' : 'Edit'}
                </Button>
              </div>
            </div>
            {editing ? (
              <RoutineEditor key={active.id} routine={active} onDelete={() => void remove(active)} />
            ) : (
              <RoutineChecklist routine={active} onEdit={() => setEditing(true)} />
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-5xl space-y-6 p-5">
            <section className="rounded-2xl bg-accent/10 p-5 ring-1 ring-accent/20">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-xs font-medium text-accent">
                    <CalendarDays size={14} />
                    {new Intl.DateTimeFormat(undefined, {
                      timeZone: settings.timezone,
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                    }).format(now)}
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold">Make time for yourself.</h2>
                  <p className="mt-1 text-sm text-muted">
                    {finished} of {todayItems.length} routines complete today. One small step at a time.
                  </p>
                </div>
                <span className="rounded-xl bg-hover px-3 py-2 text-xl font-semibold text-accent">{percent}%</span>
              </div>
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${percent}%` }} />
              </div>
            </section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'today', label: 'Today' },
                  { value: 'all', label: 'All routines' },
                ]}
              />
              <span className="flex items-center gap-1.5 text-xs text-faint">
                <Clock3 size={13} />
                {settings.timezone}
              </span>
            </div>
            <div className="grid gap-3 @min-2xl/app:grid-cols-2">
              {visible.map((routine) => {
                const { done, total } = routineProgress(routine)
                const complete = total > 0 && done === total
                return (
                  <button
                    key={routine.id}
                    type="button"
                    onClick={() => {
                      setActiveId(routine.id)
                      setEditing(false)
                    }}
                    className="rounded-2xl border border-line bg-hover/30 p-4 text-left transition hover:border-accent/50 hover:bg-hover"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                        <KindIcon kind={routine.kind} />
                      </span>
                      <span className={cn('text-xs', complete ? 'text-accent' : 'text-faint')}>
                        {complete ? 'Complete' : `${done} / ${total} steps`}
                      </span>
                    </div>
                    <h3 className="mt-3 font-semibold">{routine.name || 'Untitled routine'}</h3>
                    <p className="mt-1 text-xs text-muted">{scheduleLabel(routine)}</p>
                    <div className="mt-4 h-1 overflow-hidden rounded-full bg-line">
                      <div className="h-full bg-accent" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
                    </div>
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-faint">
                      <Bell size={12} />
                      {routine.schedule?.reminder && !routine.schedule.paused ? 'Reminder on' : 'Reminder off'}
                    </p>
                  </button>
                )
              })}
            </div>
            {!visible.length && (
              <div className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">
                {loaded ? 'Nothing scheduled here. Add a routine or try a starter below.' : 'Loading your routines…'}
              </div>
            )}
            <section>
              <h2 className="text-sm font-semibold">Start with the everyday things</h2>
              <p className="mt-1 text-xs text-muted">Add a starter, then choose the time that works for you.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {STARTERS.map((starter) => (
                  <Button
                    key={starter.name}
                    onClick={() => {
                      const routine = routineStore.create({
                        name: starter.name,
                        kind: starter.kind,
                        steps: steps(...starter.texts),
                        order: Date.now(),
                        schedule: { time: starter.time, days: EVERY_DAY, reminder: true, paused: false },
                      })
                      setActiveId(routine.id)
                      setEditing(true)
                    }}
                  >
                    <Plus size={13} />
                    {starter.name}
                  </Button>
                ))}
              </div>
            </section>
            <div className="rounded-xl border border-line p-4 text-xs leading-relaxed text-muted">
              <p className="flex items-center gap-2 font-medium text-fg">
                <Bell size={14} />
                Reminders that fit your day
              </p>
              <p className="mt-1">
                {storage().backend === 'mariadb'
                  ? 'Reminders run on the server, even when Routines is closed. FoxOS alerts appear when you are connected. Enable Discord in reminder settings for alerts away from FoxOS.'
                  : 'Keep FoxOS open for reminders in this browser. Server storage is needed for alerts while FoxOS is closed.'}
              </p>
              <button
                type="button"
                className="mt-2 text-accent hover:underline"
                onClick={() => launchApp('settings', { section: 'reminders' })}
              >
                Reminder settings{!settings.notifyFoxOS && ' · FoxOS alerts are off'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function RoutineChecklist({ routine, onEdit }: { routine: Routine; onEdit: () => void }) {
  const done = doneToday(routine)
  const { done: count, total } = routineProgress(routine)
  return (
    <div className="mt-6 space-y-3">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>Today's checklist</span>
        <span>
          {count} of {total} complete
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-accent transition-all" style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
      </div>
      {!total && (
        <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
          No active steps yet.{' '}
          <button type="button" className="text-accent" onClick={onEdit}>
            Add steps
          </button>
        </div>
      )}
      {routine.steps
        .filter((s) => s.enabled)
        .map((step) => {
          const checked = done.includes(step.id)
          return (
            <button
              key={step.id}
              type="button"
              role="checkbox"
              aria-checked={checked}
              onClick={() =>
                routineStore.update(routine.id, {
                  completedOn: careToday(),
                  completedSteps: checked ? done.filter((id) => id !== step.id) : [...done, step.id],
                })
              }
              className={cn(
                'flex w-full items-center gap-4 rounded-xl border px-4 py-4 text-left transition',
                checked ? 'border-accent/30 bg-accent/10' : 'border-line bg-hover/30 hover:bg-hover',
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                  checked ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
                )}
              >
                {checked && <Check size={16} />}
              </span>
              <span className={cn(checked && 'text-faint line-through')}>{step.text}</span>
            </button>
          )
        })}
      {total > 0 && count === total && (
        <div className="flex items-center gap-3 rounded-xl bg-accent/10 p-4 text-sm text-accent">
          <Sparkles size={18} />
          All done for today. Nice and steady.
        </div>
      )}
    </div>
  )
}

function RoutineEditor({ routine, onDelete }: { routine: Routine; onDelete: () => void }) {
  const [draft, setDraft] = useState('')
  const setSteps = (next: RoutineStep[]) => routineStore.update(routine.id, { steps: next })
  const move = (index: number, delta: number) => {
    const next = [...routine.steps]
    if (index + delta < 0 || index + delta >= next.length) return
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    setSteps(next)
  }
  const add = () => {
    if (!draft.trim()) return
    setSteps([...routine.steps, { id: uid(), text: draft.trim(), enabled: true }])
    setDraft('')
  }
  return (
    <div className="mt-6 space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-40 flex-1 space-y-2 text-xs text-muted">
          <span className="block">Name</span>
          <TextInput value={routine.name} onChange={(e) => routineStore.update(routine.id, { name: e.target.value })} />
        </label>
        <Segmented<Routine['kind']>
          value={routine.kind}
          onChange={(kind) => routineStore.update(routine.id, { kind })}
          options={[
            { value: 'morning', label: 'Morning' },
            { value: 'evening', label: 'Evening' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
      </div>
      <RoutineSchedule routine={routine} />
      <section>
        <h3 className="mb-3 text-sm font-semibold">Your steps</h3>
        <div className="space-y-2">
          {routine.steps.map((step, index) => (
            <div key={step.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-2">
              <input
                type="checkbox"
                aria-label={`Enable ${step.text}`}
                checked={step.enabled}
                onChange={(e) =>
                  setSteps(routine.steps.map((s) => (s.id === step.id ? { ...s, enabled: e.target.checked } : s)))
                }
              />
              <input
                aria-label="Step text"
                value={step.text}
                onChange={(e) =>
                  setSteps(routine.steps.map((s) => (s.id === step.id ? { ...s, text: e.target.value } : s)))
                }
                className={cn(
                  'min-w-20 flex-1 bg-transparent text-sm outline-none focus:ring-1 focus:ring-accent',
                  !step.enabled && 'text-faint line-through',
                )}
              />
              <div className="flex">
                <IconButton aria-label="Move step up" disabled={index === 0} onClick={() => move(index, -1)}>
                  <ArrowUp size={14} />
                </IconButton>
                <IconButton
                  aria-label="Move step down"
                  disabled={index === routine.steps.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={14} />
                </IconButton>
                <IconButton
                  aria-label="Delete step"
                  onClick={() => setSteps(routine.steps.filter((s) => s.id !== step.id))}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <TextInput
            aria-label="New step"
            placeholder="Add a small step…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add()
            }}
          />
          <Button onClick={add} disabled={!draft.trim()}>
            <Plus size={14} />
            Add
          </Button>
        </div>
        <p className="mt-2 text-xs text-faint">
          Use the arrows to reorder. Unchecked steps stay saved and are hidden from your checklist.
        </p>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-xs text-faint">Changes save automatically.</p>
        <Button variant="danger" onClick={onDelete}>
          <Trash2 size={13} />
          Delete routine
        </Button>
      </div>
    </div>
  )
}

function RoutineSchedule({ routine }: { routine: Routine }) {
  const settings = useCareSettings((s) => s.settings)
  const schedule = routine.schedule
  const update = (patch: Partial<NonNullable<Routine['schedule']>>) =>
    routineStore.update(routine.id, {
      schedule: { time: '08:00', days: EVERY_DAY, reminder: false, paused: false, ...schedule, ...patch },
    })
  return (
    <section className="rounded-2xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Clock3 size={16} />
          Schedule
        </h3>
        <Switch
          label="Schedule routine"
          checked={!!schedule}
          onChange={(on) => (on ? update({}) : routineStore.update(routine.id, { schedule: undefined }))}
        />
      </div>
      {!schedule ? (
        <p className="mt-2 text-xs text-muted">
          An anytime checklist. Turn on a schedule to choose a time and reminders.
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <label className="space-y-2 text-xs text-muted">
              <span className="block">Time · {settings.timezone}</span>
              <TextInput
                aria-label="Routine time"
                type="time"
                required
                value={schedule.time}
                onChange={(e) => {
                  if (e.target.value) update({ time: e.target.value })
                }}
              />
            </label>
            <div>
              <p className="mb-2 text-xs text-muted">Repeat on</p>
              <div className="flex flex-wrap gap-1">
                {DAYS.map((day, i) => (
                  <button
                    key={day}
                    type="button"
                    aria-label={day}
                    aria-pressed={schedule.days.includes(i)}
                    onClick={() =>
                      update({
                        days: schedule.days.includes(i)
                          ? schedule.days.filter((d) => d !== i)
                          : [...schedule.days, i].sort(),
                      })
                    }
                    className={cn(
                      'h-8 rounded-lg px-2 text-xs',
                      schedule.days.includes(i) ? 'bg-accent text-accent-fg' : 'bg-hover text-muted',
                    )}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {!schedule.days.length && (
            <p className="mt-2 text-xs text-amber-500">
              Choose at least one day for this routine to appear and send reminders.
            </p>
          )}
          <div className="mt-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm">Remind me</p>
              <p className="text-xs text-muted">One reminder at the scheduled time, unless already complete.</p>
            </div>
            <Switch
              label="Routine reminders"
              checked={schedule.reminder}
              onChange={(reminder) => update({ reminder })}
            />
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm">Pause routine</p>
              <p className="text-xs text-muted">Take a break from the schedule and reminders.</p>
            </div>
            <Switch label="Pause routine" checked={schedule.paused} onChange={(paused) => update({ paused })} />
          </div>
          <p className="mt-4 text-xs text-faint">
            For another time, add a separate routine, such as morning and evening brushing.
          </p>
          {schedule.reminder && (
            <button
              type="button"
              className="mt-2 text-xs text-accent hover:underline"
              onClick={() => launchApp('settings', { section: 'reminders' })}
            >
              Delivery channels and timezone{!settings.notifyFoxOS && ' · FoxOS alerts are off'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
