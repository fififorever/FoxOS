import { useEffect, useState, type ReactNode } from 'react'
import { Download, LogOut, Monitor, RefreshCw } from 'lucide-react'
import { AUDIT_ACTIONS, type AdminUser } from '@shared/admin'
import { APP_CATALOG } from '@shared/apps'
import { STORAGE_LABELS, type InsightPeriod, type StorageSlice, type UserInsights } from '@shared/adminInsights'
import { cn, formatBytes } from '@/lib/format'
import { admin } from '@/os/admin'
import { dialogs } from '@/os/ui/dialogs'
import { Button } from '@/shell/ui/controls'
import { TextArea } from '@/shell/ui/personal'
import {
  ActivityChart,
  ActivityMetrics,
  AppUsage,
  downloadCsv,
  InsightCard,
  MeasurementNote,
  PeriodSelect,
  timestamp,
  UsagePatterns,
} from './InsightsUI'
import { AppAccessSection } from './AppAccessSection'

function StorageBreakdown({ slices }: { slices: StorageSlice[] }) {
  const total = slices.reduce((n, s) => n + s.bytes, 0)
  const count = slices.reduce((n, s) => n + s.records, 0)
  return (
    <InsightCard
      title="Saved data"
      hint={`${formatBytes(total)} · ${count.toLocaleString()} stored records · current snapshot`}
    >
      <div className="space-y-3">
        {slices.map((slice) => (
          <div key={slice.collection} title={`Last saved ${timestamp(slice.updatedAt)}`}>
            <div className="flex items-baseline justify-between gap-2 text-[0.78rem]">
              <span>
                {STORAGE_LABELS[slice.collection]}{' '}
                <span className="text-[0.68rem] text-faint">({slice.records.toLocaleString()})</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted">{formatBytes(slice.bytes)}</span>
            </div>
            <div className="mt-1.5 h-1 rounded-full bg-hover">
              <div
                className="h-full rounded-full bg-accent/60"
                style={{ width: `${total ? Math.max(1, (slice.bytes / total) * 100) : 0}%` }}
              />
            </div>
          </div>
        ))}
        {!slices.length && <p className="py-3 text-[0.8rem] text-faint">This account has no saved data.</p>}
      </div>
      <p className="mt-4 text-[0.7rem] text-faint">
        Payload sizes exclude database overhead, integrations, and activity history. Counts and last-save times are
        metadata; personal content stays out of this view.
      </p>
    </InsightCard>
  )
}

function AccountNote({ userId, initial, onSaved }: { userId: string; initial: string; onSaved: () => void }) {
  const [note, setNote] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  // A refresh can pick up another administrator's edit without replacing an unsaved draft.
  useEffect(() => {
    if (note === saved) setNote(initial)
    setSaved(initial)
  }, [initial])
  return (
    <InsightCard
      title="Internal account note"
      hint="Visible to superusers only. Useful for support context and follow-ups."
    >
      <TextArea
        aria-label="Internal account note"
        rows={4}
        maxLength={2000}
        value={note}
        onChange={(e) => {
          setNote(e.target.value)
          setMessage('')
        }}
        placeholder="Add context for the next person managing this account…"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={busy || note === saved}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              const result = await admin.saveNote(userId, note)
              setSaved(result.note)
              setNote(result.note)
              setMessage('Saved')
              onSaved()
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : 'Save note'}
        </Button>
        {note !== saved && (
          <Button
            disabled={busy}
            onClick={() => {
              setNote(saved)
              setError(null)
            }}
          >
            Discard
          </Button>
        )}
        <span className="ml-auto text-[0.7rem] text-faint">{note.length} / 2,000</span>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[0.8rem] text-red-400">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-2 text-[0.8rem] text-emerald-400">
          {message}
        </p>
      )}
    </InsightCard>
  )
}

type Tab = 'insights' | 'access' | 'sessions' | 'controls' | 'history'
const TABS: { id: Tab; label: string }[] = [
  { id: 'insights', label: 'Insights' },
  { id: 'access', label: 'App access' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'controls', label: 'Controls & notes' },
  { id: 'history', label: 'History' },
]

export function UserPanels({
  user,
  onChanged,
  children,
}: {
  user: AdminUser
  onChanged: (user: AdminUser) => void
  children: ReactNode
}) {
  const [tab, setTab] = useState<Tab>('insights')
  const [days, setDays] = useState<InsightPeriod>(30)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<UserInsights | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const reload = () => setRevision((r) => r + 1)
  useEffect(() => {
    let active = true
    setData(null)
    setError(null)
    admin.userInsights(user.id, days).then(
      (d) => {
        if (active) setData(d)
      },
      (e: Error) => {
        if (active) setError(e.message)
      },
    )
    return () => {
      active = false
    }
  }, [user, days, revision])
  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Account details">
        {TABS.map((t, index) => (
          <button
            type="button"
            key={t.id}
            role="tab"
            aria-selected={t.id === tab}
            tabIndex={t.id === tab ? 0 : -1}
            aria-controls={`account-panel-${user.id}`}
            id={`account-tab-${user.id}-${t.id}`}
            className={cn(
              'shrink-0 border-b-2 px-3 py-2.5 text-[0.78rem] font-medium transition',
              t.id === tab ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-fg',
            )}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              const next =
                e.key === 'ArrowRight'
                  ? (index + 1) % TABS.length
                  : e.key === 'ArrowLeft'
                    ? (index + TABS.length - 1) % TABS.length
                    : e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? TABS.length - 1
                        : null
              if (next === null) return
              e.preventDefault()
              setTab(TABS[next].id)
              e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`account-panel-${user.id}`}
        aria-labelledby={`account-tab-${user.id}-${tab}`}
        className="space-y-4"
      >
        {tab === 'access' && <AppAccessSection key={`${user.id}:${user.role}`} user={user} onChanged={onChanged} />}
        {tab === 'controls' && (
          <>
            {children}
            {data && <AccountNote userId={user.id} initial={data.adminNote} onSaved={reload} />}
          </>
        )}
        {tab !== 'access' && (
          <>
            {error && (
              <div role="alert" className="rounded-xl bg-red-500/10 p-3 text-[0.8rem] text-red-400">
                {error}
                <Button className="ml-2" onClick={reload}>
                  Retry
                </Button>
              </div>
            )}
            {!data && !error && (
              <p role="status" className="py-6 text-center text-[0.8rem] text-faint">
                Loading account insights…
              </p>
            )}
          </>
        )}
        {data && tab === 'insights' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PeriodSelect days={days} onChange={setDays} />
              <div className="flex gap-2">
                <Button aria-label="Refresh account insights" onClick={reload}>
                  <RefreshCw size={14} />
                </Button>
                <Button
                  onClick={() =>
                    downloadCsv(`foxos-${user.username}-${days}d.csv`, [
                      ['App', 'Active seconds', 'Opens', 'Active days', 'Last used (UTC)'],
                      ...data.activity.apps.map((a) => [
                        APP_CATALOG[a.appId].name,
                        Math.round(a.activeMs / 1000),
                        a.opens,
                        a.activeDays,
                        new Date(a.lastAt).toISOString(),
                      ]),
                    ])
                  }
                >
                  <Download size={14} /> CSV
                </Button>
              </div>
            </div>
            <ActivityMetrics data={data.activity} days={days} />
            {!data.activity.totals.activeDays && (
              <div className="rounded-xl bg-accent/8 p-3 text-[0.8rem] text-muted">
                No measured app activity in this period. Older accounts still have storage statistics below. New
                activity appears after the next report.
              </div>
            )}
            <ActivityChart data={data.activity} />
            <UsagePatterns data={data.activity} />
            <AppUsage data={data.activity} />
            <StorageBreakdown slices={data.storage} />
            <MeasurementNote />
          </>
        )}
        {data && tab === 'sessions' && (
          <InsightCard
            title="Signed-in sessions"
            hint="Revoke one device without signing out the others"
            action={
              <Button aria-label="Refresh sessions" onClick={reload}>
                <RefreshCw size={14} />
              </Button>
            }
          >
            {sessionError && (
              <p role="alert" className="mb-3 text-[0.8rem] text-red-400">
                {sessionError}
              </p>
            )}
            <div className="space-y-3">
              {data.sessions.map((session) => (
                <div key={session.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[0.83rem] font-medium">
                      <Monitor size={15} className="text-accent" />
                      {session.device}
                      {session.current && (
                        <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[0.66rem] text-accent">
                          This session
                        </span>
                      )}
                    </div>
                    <Button
                      disabled={!!pending || session.current}
                      onClick={async () => {
                        if (
                          !(await dialogs.confirm(`End this session for ${user.username}?`, {
                            message: `${session.device} will need to sign in again. Other sessions stay signed in.`,
                            confirmLabel: 'Revoke session',
                            danger: true,
                          }))
                        )
                          return
                        setPending(session.id)
                        setSessionError(null)
                        try {
                          await admin.revokeSession(user.id, session.id)
                          onChanged({ ...user, sessions: Math.max(0, data.sessions.length - 1) })
                          reload()
                        } catch (e) {
                          setSessionError((e as Error).message)
                        } finally {
                          setPending(null)
                        }
                      }}
                    >
                      <LogOut size={13} />
                      {pending === session.id ? 'Revoking…' : 'Revoke'}
                    </Button>
                  </div>
                  <dl className="mt-3 grid grid-cols-1 gap-2 text-[0.72rem] @min-4xl/app:grid-cols-3">
                    <div>
                      <dt className="text-faint">Signed in</dt>
                      <dd className="mt-0.5">{timestamp(session.createdAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">Last seen</dt>
                      <dd className="mt-0.5">{timestamp(session.lastSeenAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">Expires</dt>
                      <dd className="mt-0.5">{timestamp(session.expiresAt)}</dd>
                    </div>
                  </dl>
                </div>
              ))}
              {!data.sessions.length && (
                <p className="py-4 text-center text-[0.8rem] text-faint">No unexpired sessions.</p>
              )}
            </div>
            <p className="mt-4 text-[0.7rem] text-faint">
              Last seen updates about every five minutes. Several sessions can belong to the same device. Device names
              come from the browser and may be approximate.
            </p>
          </InsightCard>
        )}
        {data && tab === 'history' && (
          <InsightCard
            title="Account history"
            hint="Latest 50 Management actions performed by or affecting this account"
            action={
              <Button aria-label="Refresh account history" onClick={reload}>
                <RefreshCw size={14} />
              </Button>
            }
          >
            <ol className="divide-y divide-line">
              {data.audit.map((entry) => (
                <li key={entry.id} className="py-3 text-[0.8rem]">
                  <p>
                    <span className="font-medium">{AUDIT_ACTIONS[entry.action] ?? entry.action}</span>
                    {entry.target && <span className="text-muted"> · {entry.target}</span>}
                  </p>
                  <p className="mt-1 text-[0.7rem] text-faint">
                    {timestamp(entry.at)} · {entry.actor}
                  </p>
                  {entry.detail && <p className="mt-1 break-words text-[0.75rem] text-muted">{entry.detail}</p>}
                </li>
              ))}
              {!data.audit.length && (
                <li className="py-4 text-center text-[0.8rem] text-faint">
                  No Management actions for this account yet.
                </li>
              )}
            </ol>
          </InsightCard>
        )}
      </div>
    </div>
  )
}
