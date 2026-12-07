import { useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Clock, MinusCircle, PencilLine, Trash2, XCircle } from 'lucide-react'
import type { DoseStatus, Medication, MedicationLog, NotificationLog } from '@shared/care/models'
import { careTimezone, deleteDose, remarkDose } from '@/os/care/services'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { notify } from '@/os/notifications/store'
import { cn } from '@/lib/format'
import { Button, Segmented, Select } from '@/shell/ui/controls'
import { computeAdherence, computeHeatmap } from './adherence'
import { DOSE_TONE, formatDateTime, fromDatetimeInput, toDatetimeInput } from './format'
import { Badge, Card, Section } from './TodayView'

const PAGE_SIZE = 20

// Intensity steps for 0 / 1 / 2 / 3 / 4+ doses taken (accent mixed into the surface).
const STEPS = [
  'var(--fx-hover)',
  'color-mix(in srgb, var(--fx-accent) 25%, transparent)',
  'color-mix(in srgb, var(--fx-accent) 45%, transparent)',
  'color-mix(in srgb, var(--fx-accent) 70%, transparent)',
  'var(--fx-accent)',
]

function dayLabel(date: string, taken: number, skipped: number, missed: number): string {
  const pretty = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  if (taken === 0 && skipped === 0 && missed === 0) return `${pretty}: no doses logged`
  return `${pretty}: ${[taken > 0 && `${taken} taken`, skipped > 0 && `${skipped} skipped`, missed > 0 && `${missed} missed`].filter(Boolean).join(', ')}`
}

function Heatmap({ logs, now }: { logs: MedicationLog[]; now: number }) {
  const [weeks, setWeeks] = useState(12)
  const tz = careTimezone()
  const data = useMemo(() => computeHeatmap(logs, tz, weeks, now), [logs, tz, weeks, now])
  const held = new Set(computeAdherence(logs, tz, now).bridgedDays)
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[0.86rem] font-semibold">Last</h3>
          <Select value={String(weeks)} onChange={(e) => setWeeks(Number(e.target.value))} aria-label="Weeks">
            {[4, 8, 12, 16, 20, 26].map((w) => (
              <option key={w} value={w}>
                {w} weeks
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-1 text-[0.72rem] text-faint">
          Less
          {STEPS.map((step) => (
            <span key={step} className="h-2.5 w-2.5 rounded-[3px]" style={{ background: step }} />
          ))}
          More
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
          {data.days.map((day) => {
            const isHeld = held.has(day.date)
            const missedOnly = day.missed > 0 && day.taken === 0 && !isHeld
            return (
              <span
                key={day.date}
                title={
                  isHeld
                    ? `${dayLabel(day.date, day.taken, day.skipped, day.missed)} (held, a rest day)`
                    : dayLabel(day.date, day.taken, day.skipped, day.missed)
                }
                className={cn(
                  'h-3 w-3 rounded-[3px]',
                  isHeld ? 'ring-1 ring-accent ring-inset' : missedOnly ? 'ring-1 ring-red-400 ring-inset' : '',
                )}
                style={{ background: STEPS[Math.min(day.taken, STEPS.length - 1)] }}
              />
            )
          })}
        </div>
      </div>
      <p className="mt-2 text-[0.72rem] text-faint">
        Outlined in red: only missed doses that day. Outlined in your accent: a held rest day that kept your streak
        going.
      </p>
    </Card>
  )
}

async function remarkInteractive(log: MedicationLog, status: DoseStatus, editOnly = false) {
  if (status === log.status && !editOnly) return
  const when = await dialogs.prompt(editOnly ? 'Edit dose time' : `Mark as ${status.toLowerCase()}`, {
    message: `When? Format YYYY-MM-DDTHH:mm (${careTimezone()}).`,
    defaultValue: toDatetimeInput(status === 'TAKEN' && log.status !== 'TAKEN' ? Date.now() : log.takenAt),
    confirmLabel: 'Next',
  })
  if (when === null) return
  const takenAt = fromDatetimeInput(when.trim())
  if (takenAt === null) {
    notify({
      title: 'Not changed',
      message: 'The time should look like 2026-10-06T08:30.',
      tone: 'error',
      icon: 'medications',
    })
    return
  }
  const notes = await dialogs.prompt('Notes (optional)', {
    defaultValue: status === 'TAKEN' && log.status === 'MISSED' ? 'Re-marked as taken' : log.notes,
    confirmLabel: 'Save',
  })
  remarkDose(log.id, { status, takenAt, notes: notes ?? log.notes })
}

async function deleteInteractive(log: MedicationLog) {
  const ok = await dialogs.confirm('Delete this entry?', {
    message: `${log.medicationName || 'Medication'}, ${log.status.toLowerCase()} ${formatDateTime(log.takenAt)}.${log.status === 'TAKEN' ? ' The dose goes back into your supply count.' : ''}`,
    confirmLabel: 'Delete',
    danger: true,
  })
  if (ok) deleteDose(log.id)
}

export function HistoryView({
  meds,
  logs,
  notifications,
  now,
}: {
  meds: Medication[]
  logs: MedicationLog[]
  notifications: NotificationLog[]
  now: number
}) {
  const [tab, setTab] = useState<'doses' | 'notifications'>('doses')
  const [medFilter, setMedFilter] = useState('all')
  const [page, setPage] = useState(1)
  const adherence = computeAdherence(logs, careTimezone(), now)

  const doseRows = logs
    .filter((l) => medFilter === 'all' || l.medicationId === medFilter)
    .sort((a, b) => b.takenAt - a.takenAt)
  const notifRows = [...notifications].sort((a, b) => b.createdAt - a.createdAt)
  const total = tab === 'doses' ? doseRows.length : notifRows.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const slice = <T,>(rows: T[]) => rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-5">
      <Section title="Last 30 days">
        <Card>
          <div className="grid grid-cols-4 divide-x divide-line text-center">
            {[
              ['taken', adherence.taken, 'text-emerald-500'],
              ['skipped', adherence.skipped, 'text-amber-500'],
              ['missed', adherence.missed, 'text-red-400'],
              ['best streak', adherence.bestStreakDays, 'text-accent'],
            ].map(([label, value, tone]) => (
              <div key={label as string}>
                <p className={cn('text-[1.2rem] font-bold', tone as string)}>{value}</p>
                <p className="text-[0.74rem] text-faint">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 border-t border-line pt-2 text-center text-[0.76rem] text-faint">
            This week: {adherence.week.taken} taken, {adherence.week.skipped} skipped, {adherence.week.missed} missed
            {adherence.week.bestDay && ` · Best day: ${adherence.week.bestDay}`}
          </p>
        </Card>
      </Section>

      <Heatmap logs={logs} now={now} />

      <div className="flex items-center justify-between gap-2">
        <Segmented
          value={tab}
          onChange={(t) => {
            setTab(t)
            setPage(1)
          }}
          options={[
            { value: 'doses', label: 'Doses' },
            { value: 'notifications', label: 'Notifications' },
          ]}
        />
        {tab === 'doses' && (
          <Select
            value={medFilter}
            onChange={(e) => {
              setMedFilter(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by medication"
          >
            <option value="all">All medications</option>
            {meds.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        )}
      </div>

      {total === 0 ? (
        <Card className="py-8 text-center text-[0.86rem] text-muted">Nothing here yet</Card>
      ) : tab === 'doses' ? (
        <div className="divide-y divide-line rounded-xl border border-line">
          {slice(doseRows).map((log) => (
            <div
              key={log.id}
              className="flex items-center justify-between gap-2 px-3.5 py-2.5"
              onContextMenu={contextMenuHandler(() => [
                {
                  label: 'Mark taken',
                  icon: Check,
                  disabled: log.status === 'TAKEN',
                  action: () => void remarkInteractive(log, 'TAKEN'),
                },
                {
                  label: 'Mark skipped',
                  icon: MinusCircle,
                  disabled: log.status === 'SKIPPED',
                  action: () => void remarkInteractive(log, 'SKIPPED'),
                },
                {
                  label: 'Mark missed',
                  icon: XCircle,
                  disabled: log.status === 'MISSED',
                  action: () => void remarkInteractive(log, 'MISSED'),
                },
                separator,
                {
                  label: 'Edit time and notes',
                  icon: Clock,
                  action: () => void remarkInteractive(log, log.status, true),
                },
                separator,
                { label: 'Delete entry', icon: Trash2, danger: true, action: () => void deleteInteractive(log) },
              ])}
            >
              <div className="min-w-0">
                <p className="truncate text-[0.86rem] font-medium">{log.medicationName || 'Medication'}</p>
                <p className="text-[0.76rem] text-faint">
                  {formatDateTime(log.takenAt)}
                  {log.notes ? ` · ${log.notes}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {log.status === 'MISSED' && (
                  <Button
                    variant="primary"
                    className="h-7 px-2.5 text-[0.76rem]"
                    onClick={() => remarkDose(log.id, { status: 'TAKEN', notes: 'Re-marked as taken' })}
                  >
                    Mark taken
                  </Button>
                )}
                <Badge className={DOSE_TONE[log.status]}>{log.status.toLowerCase()}</Badge>
                <button
                  type="button"
                  aria-label="Edit or delete"
                  title="Re-mark or delete this entry"
                  className="rounded p-1 text-faint hover:bg-hover hover:text-fg"
                  onClick={contextMenuHandler(() => [
                    {
                      label: 'Mark taken',
                      icon: Check,
                      disabled: log.status === 'TAKEN',
                      action: () => void remarkInteractive(log, 'TAKEN'),
                    },
                    {
                      label: 'Mark skipped',
                      icon: MinusCircle,
                      disabled: log.status === 'SKIPPED',
                      action: () => void remarkInteractive(log, 'SKIPPED'),
                    },
                    {
                      label: 'Mark missed',
                      icon: XCircle,
                      disabled: log.status === 'MISSED',
                      action: () => void remarkInteractive(log, 'MISSED'),
                    },
                    separator,
                    { label: 'Delete entry', icon: Trash2, danger: true, action: () => void deleteInteractive(log) },
                  ])}
                >
                  <PencilLine size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line">
          {slice(notifRows).map((log) => (
            <div key={log.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[0.86rem] font-medium">{log.subject || log.type}</p>
                <p className="text-[0.76rem] text-faint">
                  {log.channel === 'FOXOS' ? 'FoxOS desktop' : log.channel} · {formatDateTime(log.createdAt)}
                  {log.attempts > 1 ? ` · ${log.attempts} attempts` : ''}
                </p>
                {log.error && <p className="mt-0.5 text-[0.76rem] text-red-400">{log.error}</p>}
              </div>
              <Badge
                className={
                  log.status === 'SUCCESS' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-red-500/15 text-red-400'
                }
              >
                {log.status.toLowerCase()}
              </Badge>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <Button disabled={current <= 1} onClick={() => setPage(current - 1)}>
            <ChevronLeft size={14} /> Prev
          </Button>
          <span className="text-[0.82rem] text-faint">
            {current} / {totalPages}
          </span>
          <Button disabled={current >= totalPages} onClick={() => setPage(current + 1)}>
            Next <ChevronRight size={14} />
          </Button>
        </div>
      )}
    </div>
  )
}
