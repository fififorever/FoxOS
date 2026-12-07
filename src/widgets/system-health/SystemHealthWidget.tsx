import { useEffect, useRef } from 'react'
import { Server } from 'lucide-react'
import type { HostHealth } from '@shared/widgets'
import { cn, formatBytes } from '@/lib/format'
import { launchApp } from '@/os/launch'
import { fetchHealth, serverAvailable, useIntegrations, usePolled } from '@/os/widgets/api'
import type { WidgetProps } from '../types'
import { formatUptime, Meter, WidgetMessage } from '../ui'
import { Sparkline } from '@/shell/ui/Sparkline'
import type { SystemHealthOptions } from '.'

const HISTORY = 40

function Host({
  host,
  history,
  showStorage,
  wide,
}: {
  host: HostHealth
  history: number[]
  showStorage: boolean
  wide: boolean
}) {
  return (
    <div className="rounded-xl bg-hover/60 p-2.5">
      <div className="mb-1.5 flex items-center gap-2">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', host.online ? 'bg-emerald-400' : 'bg-red-400')} />
        <span className="min-w-0 flex-1 truncate text-[0.82rem] font-semibold">{host.name}</span>
        {host.online && <span className="shrink-0 text-[0.7rem] text-faint">up {formatUptime(host.uptime)}</span>}
      </div>
      {host.online ? (
        <div className={cn('gap-x-4 gap-y-1.5', wide ? 'grid grid-cols-2' : 'space-y-1.5')}>
          <div>
            <Meter label={`CPU · ${host.cores} cores`} value={host.cpu} />
            {wide && <Sparkline values={history} className="mt-1 h-6 w-full" />}
          </div>
          <Meter
            label="Memory"
            value={host.memTotal ? host.memUsed / host.memTotal : 0}
            detail={`${formatBytes(host.memUsed)} / ${formatBytes(host.memTotal)}`}
          />
          {showStorage &&
            host.disks.map((d) => (
              <Meter
                key={d.name}
                label={d.name}
                value={d.total ? d.used / d.total : 0}
                detail={`${formatBytes(d.used)} / ${formatBytes(d.total)}`}
              />
            ))}
        </div>
      ) : (
        <div className="text-[0.76rem] text-faint">Offline</div>
      )}
    </div>
  )
}

export function SystemHealthWidget({ options, size }: WidgetProps<SystemHealthOptions>) {
  const integration = useIntegrations((s) => s.items.find((i) => i.id === options.integrationId))
  const loaded = useIntegrations((s) => s.loaded)
  useEffect(() => void (!loaded && useIntegrations.getState().load()), [loaded])
  const { data, error } = usePolled(
    options.integrationId && serverAvailable() ? `health|${options.integrationId}` : null,
    () => fetchHealth(options.integrationId),
    15_000,
  )
  // CPU history per host, sampled each time fresh data arrives.
  const history = useRef(new Map<string, number[]>())
  const lastSample = useRef(0)
  if (data && data.fetchedAt !== lastSample.current) {
    lastSample.current = data.fetchedAt
    for (const host of data.hosts)
      history.current.set(host.name, [...(history.current.get(host.name) ?? []), host.cpu].slice(-HISTORY))
  }

  const manage = { label: 'Manage integrations', onClick: () => launchApp('widgets', { section: 'integrations' }) }
  if (!serverAvailable()) return <WidgetMessage icon={<Server size={22} />} title="Needs the FoxOS server" />
  if (!options.integrationId)
    return (
      <WidgetMessage
        icon={<Server size={22} />}
        title="No integration chosen"
        hint="Connect Proxmox, then pick it in the widget settings."
        action={manage}
      />
    )
  if (loaded && !integration)
    return (
      <WidgetMessage
        icon={<Server size={22} />}
        title="Integration removed"
        hint="Pick another one in the widget settings."
        action={manage}
      />
    )
  if (!data)
    return (
      <WidgetMessage
        title={error ? 'Could not load host health' : 'Loading...'}
        hint={error ?? undefined}
        action={error ? manage : undefined}
      />
    )

  return (
    <div className="flex h-full flex-col gap-2 overflow-auto p-3">
      {error && (
        <div className="truncate text-[0.7rem] text-amber-400" title={error}>
          Stale: {error}
        </div>
      )}
      {data.hosts.map((host) => (
        <Host
          key={host.name}
          host={host}
          history={history.current.get(host.name) ?? []}
          showStorage={options.showStorage}
          wide={size.w >= 4}
        />
      ))}
      {data.hosts.length === 0 && (
        <WidgetMessage
          title="No hosts visible"
          hint={`The token for ${integration?.name ?? 'this integration'} cannot see any nodes.`}
        />
      )}
    </div>
  )
}
