import { useEffect } from 'react'
import { Box, Boxes, Monitor } from 'lucide-react'
import { cn, formatBytes } from '@/lib/format'
import { launchApp } from '@/os/launch'
import { fetchGuests, serverAvailable, useIntegrations, usePolled } from '@/os/widgets/api'
import type { WidgetProps } from '../types'
import { formatUptime, WidgetHeader, WidgetMessage } from '../ui'
import type { GuestsOptions } from '.'

export function GuestsWidget({ options, size }: WidgetProps<GuestsOptions>) {
  const integration = useIntegrations((s) => s.items.find((i) => i.id === options.integrationId))
  const loaded = useIntegrations((s) => s.loaded)
  useEffect(() => void (!loaded && useIntegrations.getState().load()), [loaded])
  const { data, error } = usePolled(
    options.integrationId && serverAvailable() ? `guests|${options.integrationId}` : null,
    () => fetchGuests(options.integrationId),
    15_000,
  )

  const manage = { label: 'Manage integrations', onClick: () => launchApp('widgets', { section: 'integrations' }) }
  if (!serverAvailable()) return <WidgetMessage icon={<Boxes size={22} />} title="Needs the FoxOS server" />
  if (!options.integrationId)
    return (
      <WidgetMessage
        icon={<Boxes size={22} />}
        title="No integration chosen"
        hint="Connect Proxmox, then pick it in the widget settings."
        action={manage}
      />
    )
  if (loaded && !integration)
    return <WidgetMessage icon={<Boxes size={22} />} title="Integration removed" action={manage} />
  if (!data)
    return (
      <WidgetMessage
        title={error ? 'Could not reach Proxmox' : 'Loading...'}
        hint={error ?? undefined}
        action={error ? manage : undefined}
      />
    )

  const guests = data.guests.filter(
    (g) => (options.type === 'all' || g.type === options.type) && (options.show === 'all' || g.running),
  )
  const running = data.guests.filter((g) => g.running).length
  return (
    <div className="flex h-full flex-col p-3">
      <WidgetHeader
        icon={<Boxes size={14} />}
        title={integration?.name ?? 'Proxmox'}
        right={error ? 'stale' : `${running}/${data.guests.length} running`}
      />
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-auto">
        {guests.map((g) => (
          <li
            key={g.id}
            className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[0.8rem] hover:bg-hover"
            title={`${g.id} on ${g.node}${g.running ? `, up ${formatUptime(g.uptime)}` : ''}`}
          >
            <span className={cn('h-2 w-2 shrink-0 rounded-full', g.running ? 'bg-emerald-400' : 'bg-line-strong')} />
            {g.type === 'vm' ? (
              <Monitor size={13} className="shrink-0 text-faint" />
            ) : (
              <Box size={13} className="shrink-0 text-faint" />
            )}
            <span className={cn('min-w-0 flex-1 truncate', !g.running && 'text-muted')}>{g.name}</span>
            {g.running && size.w >= 3 && (
              <span className="shrink-0 text-[0.7rem] text-faint tabular-nums">
                {Math.round(g.cpu * 100)}% · {formatBytes(g.memUsed)}
              </span>
            )}
          </li>
        ))}
        {guests.length === 0 && <li className="px-1.5 py-1 text-[0.78rem] text-faint">Nothing matches.</li>}
      </ul>
    </div>
  )
}
