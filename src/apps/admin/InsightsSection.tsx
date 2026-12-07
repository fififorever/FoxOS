import { useEffect, useState } from 'react'
import { ArrowUpRight, Download, RefreshCw, ShieldAlert, Users } from 'lucide-react'
import type { AdminUser } from '@shared/admin'
import type { InsightPeriod, ManagementInsights } from '@shared/adminInsights'
import { APP_CATALOG } from '@shared/apps'
import { admin } from '@/os/admin'
import { formatBytes } from '@/lib/format'
import { Button, Select } from '@/shell/ui/controls'
import {
  activeTime,
  ActivityChart,
  ActivityMetrics,
  AppUsage,
  downloadCsv,
  InsightCard,
  MeasurementNote,
  Metric,
  number,
  PeriodSelect,
} from './InsightsUI'

export function InsightsSection({ onOpenUser }: { onOpenUser: (id: string) => void }) {
  const [days, setDays] = useState<InsightPeriod>(30)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<{ insights: ManagementInsights; users: AdminUser[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sort, setSort] = useState('time')
  useEffect(() => {
    let active = true
    setData(null)
    setError(null)
    Promise.all([admin.insights(days), admin.users()]).then(
      ([insights, users]) => {
        if (active) setData({ insights, users })
      },
      (e: Error) => {
        if (active) setError(e.message)
      },
    )
    return () => {
      active = false
    }
  }, [days, revision])
  const users = data?.users ?? []
  const insights = data?.insights
  const byId = new Map(users.map((u) => [u.id, u]))
  const enabled = users.filter((u) => !u.disabledAt)
  const dormant = enabled.filter(
    (u) => !u.lastSeenAt || u.lastSeenAt < (insights?.generatedAt ?? Date.now()) - 30 * 86_400_000,
  )
  const password = enabled.filter((u) => u.mustChangePassword)
  const activeUsers = insights?.users.filter((u) => u.activeDays > 0).length ?? 0
  const totalStorage = users.reduce((n, u) => n + u.storageBytes, 0)
  const ranked = [...(insights?.users ?? [])].sort((a, b) =>
    sort === 'storage'
      ? (byId.get(b.userId)?.storageBytes ?? 0) - (byId.get(a.userId)?.storageBytes ?? 0)
      : sort === 'days'
        ? b.activeDays - a.activeDays
        : b.activeMs - a.activeMs || b.opens - a.opens,
  )
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6 @max-2xl/app:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 text-[0.68rem] font-semibold tracking-[0.16em] text-accent uppercase">
            Management / Insights
          </div>
          <h2 className="text-[1.5rem] font-semibold tracking-tight">Your FoxOS, by the numbers</h2>
          <p className="mt-1 text-[0.8rem] text-muted">
            Account health, app adoption, and the patterns behind everyday use.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PeriodSelect days={days} onChange={setDays} />
          <Button aria-label="Refresh insights" onClick={() => setRevision((r) => r + 1)}>
            <RefreshCw size={14} />
          </Button>
          <Button
            disabled={!data}
            onClick={() =>
              downloadCsv(`foxos-accounts-${days}d.csv`, [
                [
                  'Username',
                  'Role',
                  'Status',
                  'Active minutes',
                  'App opens',
                  'Active days',
                  'Apps used',
                  'Storage bytes',
                  'Sessions',
                ],
                ...ranked.map((u) => {
                  const account = byId.get(u.userId)!
                  return [
                    account.username,
                    account.role,
                    account.disabledAt ? 'Disabled' : 'Enabled',
                    Math.round(u.activeMs / 60_000),
                    u.opens,
                    u.activeDays,
                    u.appsUsed,
                    account.storageBytes,
                    account.sessions,
                  ]
                }),
              ])
            }
          >
            <Download size={14} /> CSV
          </Button>
        </div>
      </div>
      {error && (
        <div role="alert" className="rounded-xl bg-red-500/10 p-4 text-[0.84rem] text-red-400">
          {error}
          <Button className="ml-3" onClick={() => setRevision((r) => r + 1)}>
            Retry
          </Button>
        </div>
      )}
      {!data && !error && (
        <p role="status" className="py-12 text-center text-sm text-faint">
          Gathering account insights…
        </p>
      )}
      {data && insights && (
        <>
          <div className="grid grid-cols-2 gap-3 @min-4xl/app:grid-cols-4">
            <Metric
              label="Accounts"
              value={number(users.length)}
              hint={`${enabled.length} enabled · ${users.length - enabled.length} disabled`}
              icon={<Users size={16} />}
            />
            <Metric
              label="Active accounts"
              value={number(activeUsers)}
              hint={`${users.length ? Math.round((activeUsers / users.length) * 100) : 0}% used an app in this period`}
            />
            <Metric label="Saved data" value={formatBytes(totalStorage)} hint="Records and files" />
            <Metric
              label="Signed-in sessions"
              value={number(users.reduce((n, u) => n + u.sessions, 0))}
              hint="Unexpired sessions across accounts"
            />
          </div>
          <ActivityMetrics data={insights.activity} days={days} />
          <ActivityChart data={insights.activity} dailyActive={insights.dailyActive} />
          <div className="grid items-start gap-4 @min-5xl/app:grid-cols-2">
            <AppUsage data={insights.activity} />
            <div className="space-y-4">
              <InsightCard title="Account health" hint="Accounts that may need a closer look">
                <div className="space-y-3 text-[0.8rem]">
                  <div className="flex items-center gap-2">
                    <ShieldAlert size={15} className="text-amber-400" />
                    <span className="flex-1">Password change required</span>
                    <span className="font-semibold tabular-nums">{password.length}</span>
                  </div>
                  {password.slice(0, 3).map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      className="flex w-full items-center justify-between rounded-lg bg-hover/60 px-3 py-2 text-left hover:bg-hover"
                      onClick={() => onOpenUser(u.id)}
                    >
                      {u.username}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                  <div className="flex items-center justify-between border-t border-line pt-3">
                    <span>Never seen or inactive for 30 days</span>
                    <span className="font-semibold tabular-nums">{dormant.length}</span>
                  </div>
                  {dormant.slice(0, 3).map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      className="flex w-full items-center justify-between rounded-lg bg-hover/60 px-3 py-2 text-left hover:bg-hover"
                      onClick={() => onOpenUser(u.id)}
                    >
                      {u.username}
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                  <p className="border-t border-line pt-3 text-[0.72rem] text-faint">
                    {enabled.filter((u) => u.role === 'superuser').length} enabled superusers ·{' '}
                    {users.filter((u) => Object.keys(u.appOverrides).length > 0).length} accounts with custom app
                    access.
                  </p>
                </div>
              </InsightCard>
              <InsightCard title="App adoption" hint="Share of all accounts using each app in this period">
                <div className="space-y-3">
                  {insights.appAdoption.slice(0, 5).map((app) => (
                    <div key={app.appId} className="text-[0.78rem]">
                      <div className="flex justify-between">
                        <span>{APP_CATALOG[app.appId].name}</span>
                        <span className="text-muted">
                          {app.users} / {users.length} accounts
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-hover">
                        <div
                          className="h-full rounded-full bg-accent/60"
                          style={{ width: `${users.length ? (app.users / users.length) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {!insights.appAdoption.length && (
                    <p className="text-[0.8rem] text-faint">Adoption appears as activity is collected.</p>
                  )}
                </div>
              </InsightCard>
            </div>
          </div>
          <InsightCard
            title="Account explorer"
            hint="Select an account for its activity, storage, sessions, and controls"
            action={
              <Select aria-label="Sort accounts" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="time">Most active time</option>
                <option value="days">Most active days</option>
                <option value="storage">Most storage</option>
              </Select>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[0.8rem]">
                <thead className="text-[0.68rem] text-faint">
                  <tr>
                    <th className="pb-3 font-medium">Account</th>
                    <th className="px-3 pb-3 text-right font-medium">Time</th>
                    <th className="px-3 pb-3 text-right font-medium">Days</th>
                    <th className="pb-3 text-right font-medium">Storage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {ranked.map((u) => {
                    const account = byId.get(u.userId)
                    if (!account) return null
                    return (
                      <tr key={u.userId} className="hover:bg-hover/40">
                        <td className="py-3">
                          <button
                            type="button"
                            className="flex items-center gap-1.5 text-left font-medium text-accent hover:underline"
                            onClick={() => onOpenUser(u.userId)}
                          >
                            {account.username}
                            <ArrowUpRight size={12} />
                          </button>
                          <span className="text-[0.66rem] text-faint">
                            {account.disabledAt ? 'Disabled' : account.role === 'superuser' ? 'Superuser' : 'User'} ·{' '}
                            {u.appsUsed} apps
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 text-right tabular-nums">{activeTime(u.activeMs)}</td>
                        <td className="px-3 text-right tabular-nums">{u.activeDays}</td>
                        <td className="whitespace-nowrap text-right tabular-nums">
                          {formatBytes(account.storageBytes)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </InsightCard>
          <MeasurementNote />
          <p className="text-[0.68rem] text-faint">Updated {new Date(insights.generatedAt).toLocaleTimeString()}</p>
        </>
      )}
    </div>
  )
}
