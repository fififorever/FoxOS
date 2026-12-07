import type { ReactNode } from 'react'
import { cn } from '@/lib/format'

/** Centered note inside a widget: not configured yet, needs the server, failed to load... */
export function WidgetMessage({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode
  title: string
  hint?: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 p-3 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <div className="text-[0.82rem] font-medium text-muted">{title}</div>
      {hint && <div className="max-w-60 text-[0.74rem] text-faint">{hint}</div>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-1 text-[0.76rem] font-medium text-accent hover:underline"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

/** Header line used by list-style widgets. */
export function WidgetHeader({ icon, title, right }: { icon?: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      {icon && <span className="text-accent">{icon}</span>}
      <span className="min-w-0 flex-1 truncate text-[0.8rem] font-semibold">{title}</span>
      {right && <span className="shrink-0 text-[0.7rem] text-faint">{right}</span>}
    </div>
  )
}

/** Horizontal usage bar; turns amber and red as it fills. */
export function Meter({
  label,
  value,
  detail,
  className,
}: {
  label: ReactNode
  value: number
  detail?: ReactNode
  className?: string
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-2 text-[0.72rem]">
        <span className="truncate text-muted">{label}</span>
        <span className="shrink-0 text-faint tabular-nums">{detail ?? `${Math.round(pct)}%`}</span>
      </div>
      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-hover">
        <div
          className={cn(
            'h-full rounded-full transition-all',
            pct > 90 ? 'bg-red-400' : pct > 75 ? 'bg-amber-400' : 'bg-accent',
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

/** "3d 4h", "5h 12m", "8m". */
export function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86_400)
  const h = Math.floor((seconds % 86_400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`
}

/** A complete http(s) URL, or undefined. Half-typed input like "https://" or anything else from outside data is rejected. */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url.trim())
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname ? parsed.href : undefined
  } catch {
    return undefined
  }
}
