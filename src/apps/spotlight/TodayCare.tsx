import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, CalendarClock, Check, Clock, Pill, SkipForward, Target } from 'lucide-react'
import { formatGoalProgress, targetForDay } from '@shared/care/goals'
import type { Medication } from '@shared/care/models'
import { describeSchedule } from '@shared/care/schedule'
import { formatInTimezone } from '@shared/care/timezone'
import { refreshCare } from '@/os/care/runtime'
import {
  careToday,
  doseStatus,
  earlyDoseAt,
  logDose,
  nextAllowedDose,
  nextDose,
  scheduleOf,
  snoozeDose,
  useCareSettings,
} from '@/os/care/services'
import {
  appointmentStore,
  goalEntryStore,
  goalStore,
  medicationStore,
  medLogStore,
  medStateStore,
} from '@/os/care/stores'
import { launchApp } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { useRecords } from '@/os/personal/recordStore'
import { cn } from '@/lib/format'
import { canUseApp } from '@/os/auth'

const time = (ms: number, tz: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(ms)

function Block({ title, app, label, children }: { title: string; app: string; label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[0.76rem] font-medium text-muted">{title}</span>
        <button
          type="button"
          onClick={() => launchApp(app)}
          className="flex items-center gap-1 text-[0.74rem] text-faint hover:text-accent"
        >
          {label} <ArrowRight size={11} />
        </button>
      </div>
      {children}
    </div>
  )
}

/**
 * MedReminder's Home screen, folded into Spotlight: due doses with quick actions, the next
 * 24 hours of doses, appointments this week and today's goals. Renders `empty` without care data.
 * `embedded` drops Spotlight's section chrome, for the desktop widget.
 */
export function TodayCare({ embedded = false, empty = null }: { embedded?: boolean; empty?: ReactNode }) {
  const meds = useRecords(medicationStore)
  useRecords(medLogStore)
  useRecords(medStateStore)
  const appointments = useRecords(appointmentStore)
  const goals = useRecords(goalStore)
  const entries = useRecords(goalEntryStore)
  const tz = useCareSettings((s) => s.settings.timezone)
  // Re-evaluate "due" as time passes, and pick up the engine's latest state on open.
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    void medStateStore.refresh()
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const active = meds.filter((m) => canUseApp('medications') && m.isActive)
  const due = active.filter((m) => doseStatus(m, now) === 'due')
  const upcoming = active
    .filter((m) => doseStatus(m, now) === 'upcoming')
    .map((m) => ({ med: m, at: nextDose(m, now)!, earlyFor: earlyDoseAt(m, now) }))
    .sort((a, b) => a.at - b.at)
  const asNeeded = active.filter((m) => m.scheduleKind === 'AS_NEEDED')
  const soon = appointments
    .filter((a) => canUseApp('appointments') && !a.cancelled && a.startsAt >= now && a.startsAt <= now + 7 * 86_400_000)
    .sort((a, b) => a.startsAt - b.startsAt)
    .slice(0, 10)
  const today = careToday(now)
  const goalRows = goals
    .filter((g) => canUseApp('goals') && g.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((g) => {
      const target = targetForDay(g.targets, today)
      const progress = entries.filter((e) => e.goalId === g.id && e.day === today).reduce((s, e) => s + e.amount, 0)
      return { goal: g, target, progress }
    })
    .filter((r) => r.target !== null)

  if (!due.length && !upcoming.length && !asNeeded.length && !soon.length && !goalRows.length) return <>{empty}</>

  const act = (med: Medication, action: 'take' | 'skip' | 'snooze', earlyFor?: number) => {
    if (action === 'snooze') snoozeDose(med, 15)
    else if (!logDose(med, action === 'take' ? 'TAKEN' : 'SKIPPED', { earlyFor })) {
      const message =
        earlyFor === undefined ? 'This dose is unavailable.' : 'This dose is no longer available to log early.'
      notify({ title: med.name, message, icon: 'medications' })
      refreshCare()
      return
    }
    notify({
      title: med.name,
      message:
        action === 'take' ? 'Marked as taken.' : action === 'skip' ? 'Marked as skipped.' : 'Snoozed for 15 minutes.',
      icon: 'medications',
      duration: 2500,
    })
    refreshCare()
  }

  return (
    <section className={embedded ? undefined : 'border-t border-line py-5'}>
      {!embedded && <h3 className="mb-3 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Today</h3>}
      <div className="space-y-5">
        {(due.length > 0 || upcoming.length > 0 || asNeeded.length > 0) && (
          <Block
            title={due.length ? `${due.length} dose${due.length === 1 ? '' : 's'} due` : 'Medications'}
            app="medications"
            label="Medications"
          >
            <div className="space-y-1.5">
              {due.map((med) => (
                <div
                  key={med.id}
                  className="flex items-center gap-3 rounded-xl bg-accent/10 px-3 py-2 ring-1 ring-accent/30"
                >
                  <Pill size={16} className="shrink-0 text-accent" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[0.9rem] font-medium">
                      {med.name}
                      {med.dosage && <span className="ml-1.5 text-[0.8rem] font-normal text-muted">{med.dosage}</span>}
                    </div>
                    <div className="truncate text-[0.74rem] text-faint">{describeSchedule(scheduleOf(med))}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => act(med, 'take')}
                    className="flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[0.78rem] font-medium text-accent-fg hover:brightness-110"
                  >
                    <Check size={13} /> Take
                  </button>
                  <button
                    type="button"
                    onClick={() => act(med, 'skip')}
                    title="Skip this dose"
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-[0.78rem] text-muted hover:bg-hover hover:text-fg"
                  >
                    <SkipForward size={13} /> Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => act(med, 'snooze')}
                    title="Remind me in 15 minutes"
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-[0.78rem] text-muted hover:bg-hover hover:text-fg"
                  >
                    <Clock size={13} /> 15 min
                  </button>
                </div>
              ))}
              {upcoming.map(({ med, at, earlyFor }) => (
                <div key={med.id} className="-mx-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => launchApp('medications', { id: med.id })}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 text-left hover:bg-hover"
                  >
                    <span className="w-16 shrink-0 text-[0.8rem] text-muted tabular-nums">{time(at, tz)}</span>
                    <span className="min-w-0 flex-1 truncate text-[0.86rem]">
                      {med.name}
                      {med.dosage && <span className="ml-1.5 text-faint">{med.dosage}</span>}
                    </span>
                  </button>
                  {earlyFor !== null && (
                    <button
                      type="button"
                      onClick={() => act(med, 'take', earlyFor)}
                      className="mr-2 flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[0.78rem] font-medium text-accent-fg hover:brightness-110"
                    >
                      <Check size={13} /> Log early
                    </button>
                  )}
                </div>
              ))}
              {asNeeded.length > 0 && (
                <p className="text-[0.76rem] text-faint">
                  As needed:{' '}
                  {asNeeded
                    .map((m) => {
                      const allowedAt = nextAllowedDose(m, now)
                      return allowedAt ? `${m.name} (after ${time(allowedAt, tz)})` : m.name
                    })
                    .join(', ')}
                </p>
              )}
            </div>
          </Block>
        )}

        {soon.length > 0 && (
          <Block title="Appointments this week" app="appointments" label="Appointments">
            {soon.map((appt) => (
              <button
                key={appt.id}
                type="button"
                onClick={() => launchApp('appointments', { id: appt.id })}
                className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-hover"
              >
                <CalendarClock size={15} className="shrink-0 text-faint" />
                <span className="min-w-0 flex-1 truncate text-[0.86rem]">
                  {appt.title}
                  {appt.location && <span className="ml-1.5 text-faint">{appt.location}</span>}
                </span>
                <span className="shrink-0 text-[0.74rem] text-faint">
                  {formatInTimezone(new Date(appt.startsAt), tz)}
                </span>
              </button>
            ))}
          </Block>
        )}

        {goalRows.length > 0 && (
          <Block title="Today's goals" app="goals" label="Goals">
            <div className="space-y-2">
              {goalRows.map(({ goal, target, progress }) => {
                const met = progress >= target!
                return (
                  <button
                    key={goal.id}
                    type="button"
                    onClick={() => launchApp('goals', { id: goal.id })}
                    className="block w-full text-left"
                  >
                    <div className="flex items-center gap-2 text-[0.84rem]">
                      <Target size={13} className={met ? 'text-emerald-400' : 'text-faint'} />
                      <span className="min-w-0 flex-1 truncate">{goal.name}</span>
                      <span
                        className={cn('shrink-0 text-[0.76rem] tabular-nums', met ? 'text-emerald-400' : 'text-muted')}
                      >
                        {formatGoalProgress(progress, target!, goal)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-hover">
                      <div
                        className={cn('h-full rounded-full', met ? 'bg-emerald-400' : 'bg-accent')}
                        style={{ width: `${Math.min(100, (progress / target!) * 100)}%` }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
          </Block>
        )}
      </div>
    </section>
  )
}
