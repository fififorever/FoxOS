import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Moon, Sun } from 'lucide-react'
import { accountCanUseApp } from '@shared/apps'
import { formatInTimezone } from '@shared/care/timezone'
import { formatDay } from '@/lib/dates'
import { toLocalInput } from '@/lib/time'
import { useNow } from '@/lib/useNow'
import { useAccount } from '@/os/auth'
import { careToday, useCareSettings } from '@/os/care/services'
import { checkInStore } from '@/os/care/stores'
import {
  isCompletedSleep,
  logBedtime,
  rateSleep,
  saveSleepTimes,
  sleepStore,
  type CompletedSleepLog,
  type SleepLog,
} from '@/os/sleep/store'
import { dialogs } from '@/os/ui/dialogs'
import { Button, Select, TextInput } from '@/shell/ui/controls'
import { SleepTrends } from './SleepTrends'
import { formatSleepDuration, readSleepTime } from './sleep'

type Draft = { log: SleepLog | null; timezone: string; bedtime: string; wake: string }
const QUALITY = ['Very poor', 'Poor', 'Fair', 'Good', 'Excellent']
const shortDay = (day: string) => formatDay(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })

function LogRow({
  log,
  quality,
  busy,
  onEdit,
  onRate,
}: {
  log: CompletedSleepLog
  quality: number | null
  busy: boolean
  onEdit: () => void
  onRate: (quality: number | null) => void
}) {
  const clock = new Intl.DateTimeFormat(undefined, { timeZone: log.timezone, hour: 'numeric', minute: '2-digit' })
  const day = shortDay(log.day)
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div>
        <p className="text-sm font-medium">
          {formatSleepDuration(log.wakeAt - log.bedtimeAt)} in bed{' '}
          <span className="font-normal text-muted">· {day}</span>
        </p>
        <p
          className="text-xs tabular-nums text-faint"
          title={`${formatInTimezone(new Date(log.bedtimeAt), log.timezone)} to ${formatInTimezone(new Date(log.wakeAt), log.timezone)} (${log.timezone})`}
        >
          {clock.format(log.bedtimeAt)} to {clock.format(log.wakeAt)}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Sleep quality
          <Select
            aria-label={`Sleep quality for ${day}`}
            value={quality ?? ''}
            disabled={busy}
            onChange={(event) => onRate(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Unrated</option>
            {QUALITY.map((label, index) => (
              <option key={label} value={index + 1}>
                {index + 1} · {label}
              </option>
            ))}
          </Select>
        </label>
        <Button variant="ghost" aria-label={`Edit sleep log for ${day}`} onClick={onEdit} disabled={busy}>
          Edit
        </Button>
      </div>
    </div>
  )
}

export function SleepApp() {
  const logs = sleepStore((state) => state.items)
  const loaded = sleepStore((state) => state.loaded)
  const checkIns = checkInStore((state) => state.items)
  const shareWithWellbeing = useAccount((state) => accountCanUseApp(state.user, 'wellbeing'))
  const timezone = useCareSettings((state) => state.settings.timezone)
  const now = useNow(30_000)
  const today = careToday(now.getTime())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState('')

  useEffect(() => {
    const refresh = () => {
      if (saving.current) return
      void sleepStore.refresh().then(
        () => setLoadError(false),
        () => setLoadError(true),
      )
      if (shareWithWellbeing) void checkInStore.refresh().catch(() => {})
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [shareWithWellbeing])

  const openLogs = logs.filter((record) => !isCompletedSleep(record)).sort((a, b) => b.bedtimeAt - a.bedtimeAt)
  const pending = openLogs[0]
  const completed = logs.filter(isCompletedSleep).sort((a, b) => b.wakeAt - a.wakeAt)
  const linkedCheckIns = shareWithWellbeing ? checkIns : []
  const ratingsByDay = new Map(linkedCheckIns.map((entry) => [entry.day, entry]))

  const run = async (operation: () => Promise<void>) => {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    setError(null)
    setStatus('')
    try {
      await operation()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The change could not be saved. Please try again.')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  const quickLog = () => {
    const now = Date.now()
    void run(async () => {
      await sleepStore.refresh()
      if (!pending) {
        await logBedtime(now, timezone)
        return
      }
      const current = sleepStore.get(pending.id)
      if (!current || isCompletedSleep(current)) throw new Error('The open log changed. Check the latest log below.')
      await saveSleepTimes({ id: current.id, bedtimeAt: current.bedtimeAt, wakeAt: now, timezone: current.timezone })
      setStatus('Wake-up logged.')
    })
  }

  const openForm = (log: SleepLog | null) => {
    const zone = log?.timezone ?? timezone
    setDraft({
      log,
      timezone: zone,
      bedtime: log ? toLocalInput(log.bedtimeAt, zone) : '',
      wake: toLocalInput(log?.wakeAt ?? Date.now(), zone),
    })
    setError(null)
    setStatus('')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    const { log, timezone: zone } = draft
    const bedtimeAt = readSleepTime(draft.bedtime, zone, log?.bedtimeAt)
    const wakeAt = readSleepTime(draft.wake, zone, log?.wakeAt)
    if (bedtimeAt === null || wakeAt === null) {
      setError('Enter a valid date and time for both bedtime and wake-up.')
      return
    }
    void run(async () => {
      await sleepStore.refresh()
      if (log) {
        const current = sleepStore.get(log.id)
        if (current && (current.bedtimeAt !== log.bedtimeAt || current.wakeAt !== log.wakeAt)) {
          throw new Error('The times were changed elsewhere. Reopen the log to edit the latest times.')
        }
      }
      const saved = await saveSleepTimes({ id: log?.id, bedtimeAt, wakeAt, timezone: zone })
      setDraft(null)
      setStatus(`Sleep logged for ${shortDay(saved.day)}.`)
    })
  }

  const remove = async (log: SleepLog) => {
    const label = isCompletedSleep(log) ? 'Delete sleep log' : 'Discard bedtime'
    if (!(await dialogs.confirm(`${label}?`, { confirmLabel: label, danger: true }))) return
    await run(async () => {
      await sleepStore.refresh()
      const current = sleepStore.get(log.id)
      if (current && (current.bedtimeAt !== log.bedtimeAt || current.wakeAt !== log.wakeAt)) {
        throw new Error('The times were changed elsewhere. Reopen the log to review it before deleting.')
      }
      await sleepStore.commit({ deleteId: log.id })
      setDraft(null)
      setStatus(isCompletedSleep(log) ? 'Sleep log deleted.' : 'Open bedtime discarded.')
    })
  }

  const row = (log: CompletedSleepLog) => {
    const checkIn = ratingsByDay.get(log.day)
    return (
      <LogRow
        key={log.id}
        log={log}
        quality={checkIn ? checkIn.sleep : log.quality}
        busy={busy}
        onEdit={() => openForm(log)}
        onRate={(quality) =>
          void run(async () => {
            await sleepStore.refresh()
            if (shareWithWellbeing) await checkInStore.refresh()
            await rateSleep(log.id, quality, shareWithWellbeing)
          })
        }
      />
    )
  }

  const latest = completed[0]
  const actionDisabled = !loaded || busy
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-4 @min-lg/app:px-6 @min-lg/app:py-6">
        <section
          className="space-y-4 rounded-2xl border border-line bg-hover/30 p-4 @min-lg/app:p-5"
          aria-label="Log sleep"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"
                aria-hidden="true"
              >
                <Moon size={19} />
              </div>
              <div>
                <h2 className="font-semibold">{pending ? 'Bedtime recorded' : 'Log sleep'}</h2>
                <p className="text-sm text-muted" role="status">
                  {pending
                    ? formatInTimezone(new Date(pending.bedtimeAt), pending.timezone)
                    : status || 'Save the current time with one tap.'}
                </p>
              </div>
            </div>
            {!draft && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  disabled={actionDisabled}
                  onClick={(event) => {
                    if (event.detail < 2) quickLog()
                  }}
                >
                  {pending ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
                  {pending ? 'Log wake-up' : 'Log bedtime'}
                </Button>
                <Button disabled={actionDisabled} onClick={() => openForm(pending ?? null)}>
                  Log both times
                </Button>
              </div>
            )}
          </div>
          {draft && (
            <form key={draft.log?.id ?? 'new'} onSubmit={submit} className="space-y-4 border-t border-line pt-4">
              <div>
                <h3 className="text-sm font-medium">
                  {draft.log && isCompletedSleep(draft.log) ? 'Edit sleep log' : 'Enter bedtime and wake-up'}
                </h3>
                <p className="text-xs text-faint">Times in {draft.timezone}</p>
              </div>
              <div className="grid gap-3 @min-md/app:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                  Bedtime
                  <TextInput
                    type="datetime-local"
                    required
                    autoFocus
                    value={draft.bedtime}
                    disabled={busy}
                    onChange={(event) => setDraft({ ...draft, bedtime: event.target.value })}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                  Wake-up
                  <TextInput
                    type="datetime-local"
                    required
                    value={draft.wake}
                    disabled={busy}
                    onChange={(event) => setDraft({ ...draft, wake: event.target.value })}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={busy}>
                  Save log
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setDraft(null)
                    setError(null)
                  }}
                >
                  Cancel
                </Button>
                {draft.log && (
                  <Button
                    variant="ghost"
                    className="text-red-400"
                    disabled={busy}
                    onClick={() => draft.log && void remove(draft.log)}
                  >
                    {isCompletedSleep(draft.log) ? 'Delete log' : 'Discard bedtime'}
                  </Button>
                )}
              </div>
            </form>
          )}
          {loadError && (
            <div className="flex flex-wrap items-center gap-2" role="alert">
              <p className="text-sm text-muted">Sleep logs could not be loaded.</p>
              <Button
                onClick={() =>
                  void sleepStore.refresh().then(
                    () => setLoadError(false),
                    () => setLoadError(true),
                  )
                }
              >
                Retry
              </Button>
            </div>
          )}
          {!loaded && !loadError && (
            <p className="text-sm text-muted" role="status">
              Loading sleep logs…
            </p>
          )}
          {error && (
            <p className="text-sm text-red-400" role="alert">
              {error}
            </p>
          )}
          {latest && (
            <section className="space-y-2 border-t border-line pt-3" aria-label="Latest sleep log">
              <h3 className="text-xs font-medium text-faint">Latest log</h3>
              {row(latest)}
            </section>
          )}
        </section>
        <SleepTrends logs={completed} checkIns={linkedCheckIns} today={today} />
        {(completed.length > 1 || openLogs.length > 1) && (
          <section className="space-y-3" aria-label="Sleep history">
            <h2 className="font-semibold">Sleep history</h2>
            <div className="divide-y divide-line rounded-2xl border border-line px-4">
              {openLogs.slice(1).map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <p className="text-sm text-muted">
                    Open bedtime · {formatInTimezone(new Date(entry.bedtimeAt), entry.timezone)}
                  </p>
                  <Button variant="ghost" disabled={busy} onClick={() => openForm(entry)}>
                    Edit open log
                  </Button>
                </div>
              ))}
              {completed.slice(1).map((entry) => (
                <div key={entry.id} className="py-3">
                  {row(entry)}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
