import type { LucideIcon } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import { cn } from '@/lib/format'

type Props = { size?: number; className?: string } & ({ appId: string } | { icon: LucideIcon; tint: string })

/** Rounded app tile used in the taskbar, launcher, desktop and search. */
export function AppIcon(props: Props) {
  const size = props.size ?? 32
  const app = 'appId' in props ? getApp(props.appId) : undefined
  const Icon = 'icon' in props ? props.icon : app?.icon
  const tint = 'tint' in props ? props.tint : (app?.tint ?? '#5c6070')
  if (!Icon) return null
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center', props.className)}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: `linear-gradient(145deg, color-mix(in srgb, ${tint} 92%, white), color-mix(in srgb, ${tint} 78%, black))`,
        boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.25), 0 2px 6px -2px color-mix(in srgb, ${tint} 60%, black)`,
      }}
    >
      <Icon size={size * 0.56} color="white" strokeWidth={2} />
    </span>
  )
}
