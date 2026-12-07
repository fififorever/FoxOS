import { useEffect, useState } from 'react'
import { MailWarning, RefreshCw, ScrollText } from 'lucide-react'
import { AUDIT_ACTIONS, type AuditEntry, type DeliveryFailure } from '@shared/admin'
import { admin } from '@/os/admin'
import { EmptyState, IconButton } from '@/shell/ui/controls'

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = () => load().then(setData, (e: Error) => setError(e.message))
  // Loads once on open; the refresh button reloads.
  useEffect(() => void run(), [])
  return { data, error, reload: run }
}

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function Header({ title, hint, onReload }: { title: string; hint: string; onReload: () => void }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[1.3rem] font-semibold">{title}</h2>
        <p className="text-[0.82rem] text-faint">{hint}</p>
      </div>
      <IconButton aria-label="Refresh" title="Refresh" onClick={onReload}>
        <RefreshCw size={15} />
      </IconButton>
    </div>
  )
}

export function AuditSection() {
  const { data, error, reload } = useLoad<AuditEntry[]>(admin.audit)
  return (
    <div className="mx-auto max-w-3xl p-6 @max-2xl/app:p-4">
      <Header
        title="Audit log"
        hint="Every change made in Management, with who made it. Kept on the server; it cannot be edited here."
        onReload={reload}
      />
      {error && <p className="text-[0.84rem] text-red-400">{error}</p>}
      {data?.length === 0 && <EmptyState icon={<ScrollText size={28} />} title="Nothing yet" />}
      <ul className="divide-y divide-line rounded-xl ring-1 ring-line">
        {data?.map((e) => (
          <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2.5 text-[0.86rem]">
            <span className="w-32 shrink-0 text-[0.76rem] text-faint tabular-nums">{when(e.at)}</span>
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{e.actor}</span> {(AUDIT_ACTIONS[e.action] ?? e.action).toLowerCase()}
              {e.target && <span className="font-semibold"> {e.target}</span>}
              {e.detail && <span className="text-muted"> ({e.detail})</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DeliveriesSection() {
  const { data, error, reload } = useLoad<DeliveryFailure[]>(admin.deliveries)
  return (
    <div className="mx-auto max-w-3xl p-6 @max-2xl/app:p-4">
      <Header
        title="Failed deliveries"
        hint="Reminders that could not be sent by Discord, across every account, newest first. Check the webhook or bot configuration."
        onReload={reload}
      />
      {error && <p className="text-[0.84rem] text-red-400">{error}</p>}
      {data?.length === 0 && (
        <EmptyState
          icon={<MailWarning size={28} />}
          title="No failed deliveries"
          hint="Every recent reminder went out."
        />
      )}
      <ul className="space-y-2">
        {data?.map((d) => (
          <li key={d.id} className="rounded-xl px-3.5 py-2.5 ring-1 ring-line">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[0.86rem]">
              <span>
                <span className="font-semibold">{d.username}</span> · {d.channel.replace('_', ' ').toLowerCase()} ·{' '}
                {d.subject}
              </span>
              <span className="text-[0.76rem] text-faint">
                {when(d.at)} · {d.attempts} attempt{d.attempts === 1 ? '' : 's'}
              </span>
            </div>
            {d.error && <p className="mt-1 text-[0.8rem] break-words text-red-300">{d.error}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}
