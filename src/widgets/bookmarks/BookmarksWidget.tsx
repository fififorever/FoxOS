import { useState } from 'react'
import { Globe } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import { launchApp } from '@/os/launch'
import { serverAvailable } from '@/os/widgets/api'
import { cn } from '@/lib/format'
import { AppIcon } from '@/shell/ui/AppIcon'
import type { WidgetProps } from '../types'
import { safeHref, WidgetHeader, WidgetMessage } from '../ui'
import type { BookmarkLink, BookmarksOptions } from '.'

/**
 * The server looks up the icon each site declares (and can reach LAN services); in local browser
 * mode the best we can do is guess /favicon.ico.
 */
const iconUrl = (href: string) =>
  serverAvailable() ? `/api/widgets/favicon?url=${encodeURIComponent(href)}` : `${new URL(href).origin}/favicon.ico`

function LinkIcon({ link, size }: { link: BookmarkLink; size: number }) {
  const href = safeHref(link.url)
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const app = link.url.startsWith('app:') ? getApp(link.url.slice(4)) : undefined
  if (app) return <AppIcon appId={app.id} size={size} />
  if (!href || failedFor === href) return <Globe size={size * 0.7} className="text-muted" />
  return (
    <img
      src={iconUrl(href)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="rounded object-contain"
      onError={() => setFailedFor(href)}
    />
  )
}

export function BookmarksWidget({ options, size }: WidgetProps<BookmarksOptions>) {
  const links = options.links.filter((l) => l.url)
  if (!links.length) return <WidgetMessage title="No links yet" hint="Add some in the widget settings." />

  const open = (link: BookmarkLink) => {
    if (link.url.startsWith('app:')) return void launchApp(link.url.slice(4))
    const href = safeHref(link.url)
    if (href) window.open(href, '_blank', 'noopener,noreferrer')
  }

  const grid = options.layout === 'grid'
  return (
    <div className="flex h-full flex-col overflow-hidden p-3">
      {options.title && size.h > 1 && <WidgetHeader title={options.title} />}
      <div
        className={cn('min-h-0 flex-1 overflow-auto', grid ? 'grid content-start gap-1' : 'space-y-0.5')}
        style={grid ? { gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))' } : undefined}
      >
        {links.map((link, i) => (
          <button
            key={i}
            type="button"
            onClick={() => open(link)}
            title={link.url}
            className={cn(
              'rounded-lg text-left transition hover:bg-hover',
              grid
                ? 'flex flex-col items-center gap-1 p-2 text-center'
                : 'flex w-full items-center gap-2.5 px-1.5 py-1',
            )}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center">
              <LinkIcon link={link} size={grid ? 24 : 18} />
            </span>
            <span className={cn('min-w-0 truncate text-[0.82rem]', grid && 'w-full text-[0.74rem]')}>
              {link.label || link.url}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
