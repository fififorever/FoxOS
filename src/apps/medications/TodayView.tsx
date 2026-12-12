import { useEffect, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { AlarmClock, Check, Clock, Pill, Plus, SkipForward } from 'lucide-react'
import type { Medication, MedicationLog } from '@shared/care/models'
import { refreshCare } from '@/os/care/runtime'
import {
  careTimezone,
  doseStatus,
  dueSince,
  earlyDoseAt,
  logDose,
  nextAllowedDose,
  nextDose,
  snoozeDose,
} from '@/os/care/services'
import { kvGet, kvSet } from '@/os/kv'
import { notify } from '@/os/notifications/store'
import { useContextMenu } from '@/os/ui/contextMenu'
import { cn } from '@/lib/format'
import { Button, EmptyState } from '@/shell/ui/controls'
import { computeAdherence } from './adherence'
import { Confetti } from './Confetti'
import { DOSE_TONE, formatDateTime, formatGap, formatRelative, formatTime, scheduleText, supplyInfo } from './format'
import { StreakCard } from './StreakCard'

// Tier-up thresholds (STREAK_TIERS in shared/care/stats.ts), highest first; confetti fires once per tier.
const STREAK_MILESTONES = [365, 100, 60, 30, 14, 7, 3, 1]
const CELEBRATED_KEY = 'medications.celebratedMilestones'
const SNOOZE_CHOICES = [10, 15, 30, 60]

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-xl border border-line bg-hover/40 p-3.5', className)}>{children}</div>
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[0.72rem] font-medium',
        className ?? 'bg-hover text-muted',
      )}
    >
      {children}
    </span>
  )
}

function MedRow({ med, variant, now }: { med: Medication; variant: 'due' | 'upcoming' | 'as-needed'; now: number }) {
  const next = nextDose(med, now)
  const supply = supplyInfo(med)
  const allowedAt = variant === 'as-needed' ? nextAllowedDose(med, now) : null
  const earlyFor = variant === 'upcoming' ? earlyDoseAt(med, now) : null

  const act = (status: 'TAKEN' | 'SKIPPED', earlyFor?: number) => {
    if (!logDose(med, status, { earlyFor })) {
      const message =
        earlyFor === undefined
          ? 'The minimum time since your last dose has not passed.'
          : 'This dose is no longer available to log early.'
      notify({ title: med.name, message, icon: 'medications' })
      refreshCare()
      return
    }
    refreshCare()
    if (status === 'TAKEN' && med.quantityRemaining !== null && med.quantityRemaining - med.quantityPerDose <= 0) {
      notify({
        title: `${med.name}: supply used up`,
        message: 'Record a refill when you pick one up.',
        icon: 'medications',
      })
    }
  }

  const openSnooze = (e: ReactMouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    useContextMenu.getState().open(
      rect.left,
      rect.bottom + 4,
      SNOOZE_CHOICES.map((minutes) => ({
        label: `Snooze ${minutes} min`,
        icon: AlarmClock,
        action: () => {
          snoozeDose(med, minutes)
          refreshCare()
        },
      })),
    )
  }

  return (
    <Card className={variant === 'due' ? 'ring-2 ring-accent/50' : undefined}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{med.name}</p>
          <p className="text-[0.82rem] text-muted">
            {med.dosage || 'No dosage'} · {scheduleText(med)}
          </p>
          {med.instructions && <p className="mt-1 text-[0.76rem] text-faint">{med.instructions}</p>}
        </div>
        <div className="flex flex-col items-end gap-1">
          {variant === 'due' ? (
            <Badge className="bg-accent/20 text-accent">due {formatRelative(dueSince(med, now) ?? now, now)}</Badge>
          ) : variant === 'as-needed' ? (
            allowedAt !== null ? (
              <Badge className="bg-amber-500/15 text-amber-500">next {formatRelative(allowedAt, now)}</Badge>
            ) : (
              <Badge>as needed</Badge>
            )
          ) : (
            <Badge>{earlyFor === null ? formatRelative(next, now) : formatTime(earlyFor)}</Badge>
          )}
          {supply?.low && (
            <Badge className={supply.empty ? 'bg-red-500/15 text-red-400' : 'bg-amber-500/15 text-amber-500'}>
              {supply.label}
            </Badge>
          )}
        </div>
      </div>
      {variant === 'due' && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Button variant="primary" onClick={() => act('TAKEN')}>
            <Check size={14} /> Taken
          </Button>
          <Button onClick={openSnooze}>
            <AlarmClock size={14} /> Snooze
          </Button>
          <Button variant="ghost" onClick={() => act('SKIPPED')}>
            <SkipForward size={14} /> Skip
          </Button>
        </div>
      )}
      {earlyFor !== null && (
        <Button variant="primary" className="mt-3 w-full" onClick={() => act('TAKEN', earlyFor)}>
          <Check size={14} /> Log dose early
        </Button>
      )}
      {variant === 'as-needed' &&
        (allowedAt !== null ? (
          <Button className="mt-3 w-full" disabled title={`Max once every ${formatGap(med.minIntervalMinutes!)}`}>
            <Clock size={14} /> Available{' '}
            {allowedAt - now < 86_400_000 ? `at ${formatTime(allowedAt)}` : formatDateTime(allowedAt)}
          </Button>
        ) : (
          <Button variant="primary" className="mt-3 w-full" onClick={() => act('TAKEN')}>
            <Check size={14} /> Log dose
          </Button>
        ))}
    </Card>
  )
}

export function TodayView({
  meds,
  logs,
  now,
  onAdd,
}: {
  meds: Medication[]
  logs: MedicationLog[]
  now: number
  onAdd: () => void
}) {
  const adherence = computeAdherence(logs, careTimezone(), now)
  const [milestone, setMilestone] = useState<number | null>(null)

  // Celebrate each streak milestone once (highest first), remembered across sessions.
  useEffect(() => {
    if (milestone !== null) return
    const celebrated = kvGet<number[]>(CELEBRATED_KEY, [])
    const hit = STREAK_MILESTONES.find((days) => adherence.streakDays >= days && !celebrated.includes(days))
    if (hit) {
      kvSet(CELEBRATED_KEY, [...celebrated, hit])
      setMilestone(hit)
    }
  }, [adherence.streakDays, milestone])

  const statuses = meds.map((med) => ({ med, status: doseStatus(med, now) }))
  const due = statuses.filter((s) => s.status === 'due').map((s) => s.med)
  const upcoming = statuses
    .filter((s) => s.status === 'upcoming')
    .map((s) => s.med)
    .sort((a, b) => (nextDose(a, now) ?? 0) - (nextDose(b, now) ?? 0))
  const asNeeded = statuses.filter((s) => s.status === 'as-needed').map((s) => s.med)
  const lowSupply = meds.filter((m) => m.isActive && supplyInfo(m)?.low)
  const recent = logs
    .filter((l) => l.takenAt >= now - 86_400_000)
    .sort((a, b) => b.takenAt - a.takenAt)
    .slice(0, 10)
  const week = adherence.week

  if (meds.length === 0) {
    return (
      <EmptyState
        icon={<Pill size={30} />}
        title="No medications yet"
        hint="Add your first medication and FoxOS will handle the reminders."
        action={{ label: 'Add medication', onClick: onAdd }}
      />
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-5">
      {milestone !== null && <Confetti onDone={() => setMilestone(null)} />}
      {adherence.streakDays > 0 && <StreakCard adherence={adherence} milestone={milestone} />}

      {(week.taken > 0 || week.skipped > 0 || week.missed > 0) && (
        <Section title="This week">
          <Card>
            <div className="grid grid-cols-3 divide-x divide-line text-center">
              <div>
                <p className="text-[1.25rem] font-bold text-emerald-500">{week.taken}</p>
                <p className="text-[0.74rem] text-faint">taken</p>
              </div>
              <div>
                <p className="text-[1.25rem] font-bold text-amber-500">{week.skipped}</p>
                <p className="text-[0.74rem] text-faint">skipped</p>
              </div>
              <div>
                <p className="text-[1.25rem] font-bold text-red-400">{week.missed}</p>
                <p className="text-[0.74rem] text-faint">missed</p>
              </div>
            </div>
            {week.bestDay && (
              <p className="mt-3 border-t border-line pt-2 text-center text-[0.76rem] text-faint">
                Best day: <span className="font-semibold text-fg">{week.bestDay}</span>
              </p>
            )}
          </Card>
        </Section>
      )}

      <Section title="Due now">
        {due.length === 0 ? (
          <Card className="py-5 text-center text-[0.86rem] text-muted">All caught up, nothing due right now 🎉</Card>
        ) : (
          due.map((med) => <MedRow key={med.id} med={med} variant="due" now={now} />)
        )}
      </Section>

      {lowSupply.length > 0 && (
        <Section title="Refill soon">
          {lowSupply.map((med) => (
            <Card key={med.id} className="flex items-center justify-between">
              <span className="text-[0.86rem]">{med.name}</span>
              <Badge
                className={supplyInfo(med)!.empty ? 'bg-red-500/15 text-red-400' : 'bg-amber-500/15 text-amber-500'}
              >
                {supplyInfo(med)!.label}
              </Badge>
            </Card>
          ))}
        </Section>
      )}

      <Section
        title="Upcoming"
        action={
          <button
            type="button"
            onClick={onAdd}
            className="flex items-center gap-1 text-[0.8rem] font-medium text-accent hover:underline"
          >
            <Plus size={13} /> Add a medication
          </button>
        }
      >
        {upcoming.length === 0 ? (
          <Card className="py-5 text-center text-[0.86rem] text-muted">No upcoming doses</Card>
        ) : (
          upcoming.map((med) => <MedRow key={med.id} med={med} variant="upcoming" now={now} />)
        )}
      </Section>

      {asNeeded.length > 0 && (
        <Section title="As needed">
          {asNeeded.map((med) => (
            <MedRow key={med.id} med={med} variant="as-needed" now={now} />
          ))}
        </Section>
      )}

      {recent.length > 0 && (
        <Section title="Last 24 hours">
          <div className="divide-y divide-line rounded-xl border border-line">
            {recent.map((log) => (
              <div key={log.id} className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[0.86rem]">{log.medicationName}</span>
                <span className="flex items-center gap-2 text-[0.76rem] text-faint">
                  <Badge className={DOSE_TONE[log.status]}>{log.status.toLowerCase()}</Badge>
                  {formatRelative(log.takenAt, now)}
                </span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
