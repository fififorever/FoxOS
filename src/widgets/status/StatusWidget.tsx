import { Activity } from 'lucide-react'
import { cn } from '@/lib/format'
import { pingUrls, serverAvailable, usePolled } from '@/os/widgets/api'
import type { WidgetProps } from '../types'
import { safeHref, WidgetHeader, WidgetMessage } from '../ui'
import type { StatusOptions } from '.'

export function StatusWidget({ options, size }: WidgetProps<StatusOptions>) {
  const services = options.services.filter((s) => s.url.trim()).slice(0, 20)
  const urls = services.map((s) => s.url.trim())
  const { data, error } = usePolled(
    urls.length && serverAvailable() ? `ping|${urls.join('|')}` : null,
    () => pingUrls(urls),
    60_000,
  )

  if (!serverAvailable())
    return (
      <WidgetMessage
        icon={<Activity size={22} />}
        title="Needs the FoxOS server"
        hint="Checks run on the server, which isn't connected."
      />
    )
  if (!services.length)
    return (
      <WidgetMessage
        icon={<Activity size={22} />}
        title="Nothing to check"
        hint="Add services in the widget settings."
      />
    )

  const up = data?.filter((r) => r.ok).length ?? 0
  return (
    <div className="flex h-full flex-col p-3">
      {size.h > 1 && (
        <WidgetHeader
          icon={<Activity size={14} />}
          title={options.title || 'Services'}
          right={data ? `${up}/${data.length} up` : error ? 'error' : '...'}
        />
      )}
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-auto">
        {services.map((service, i) => {
          const result = data?.find((r) => r.url === urls[i])
          return (
            <li key={i}>
              <a
                href={safeHref(urls[i])}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[0.8rem] hover:bg-hover"
                title={result?.error ?? (result?.status ? `HTTP ${result.status}` : urls[i])}
              >
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    !result ? 'bg-line-strong' : result.ok ? 'bg-emerald-400' : 'bg-red-400',
                  )}
                />
                <span className="min-w-0 flex-1 truncate">{service.label || urls[i]}</span>
                <span className="shrink-0 text-[0.7rem] text-faint tabular-nums">
                  {result ? (result.ok ? `${result.ms} ms` : result.status ? String(result.status) : 'down') : ''}
                </span>
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
