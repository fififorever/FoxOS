import { Bell, Pin, PinOff, Search } from 'lucide-react'
import type { AppCategory } from '@/os/apps/types'
import { listApps } from '@/os/apps/registry'
import { launchApp } from '@/os/launch'
import { useNotifications } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { useShell } from '@/os/ui/shell'
import { wallpaperBackground } from '@/os/settings/wallpapers'
import { contextMenuHandler } from '@/os/ui/contextMenu'
import { useNow } from '@/lib/useNow'
import { AppIcon } from '@/shell/ui/AppIcon'

const CATEGORY_ORDER: AppCategory[] = [
  'Personal',
  'Care',
  'Productivity',
  'Developer',
  'Utilities',
  'Playful',
  'System',
]

function AppTile({ id, name }: { id: string; name: string }) {
  const pinned = useSettings((s) => s.settings.pinnedApps.includes(id))
  return (
    <button
      type="button"
      onClick={() => launchApp(id)}
      onContextMenu={contextMenuHandler(() => [
        {
          label: pinned ? 'Remove from favourites' : 'Add to favourites',
          icon: pinned ? PinOff : Pin,
          action: () => {
            const apps = useSettings.getState().settings.pinnedApps
            useSettings.getState().update({ pinnedApps: pinned ? apps.filter((a) => a !== id) : [...apps, id] })
          },
        },
      ])}
      className="flex flex-col items-center gap-1.5 rounded-2xl p-1.5 active:bg-white/10"
    >
      <AppIcon appId={id} size={54} />
      <span className="w-full truncate text-center text-[0.72rem] leading-tight text-white drop-shadow">{name}</span>
    </button>
  )
}

/** The phone home screen: time, search, favourites, then every app by category. */
export function HomeScreen() {
  const settings = useSettings((s) => s.settings)
  const now = useNow(10_000)
  const unread = useNotifications((s) => s.history.filter((n) => !n.read).length)
  const apps = listApps()
  const pinned = settings.pinnedApps.map((id) => apps.find((a) => a.id === id)).filter((a) => a !== undefined)
  const hour12 = !settings.use24HourClock

  return (
    <div
      className="h-full overflow-y-auto"
      style={{ background: wallpaperBackground(settings.wallpaper, settings.customWallpaper) }}
    >
      <div className="min-h-full bg-black/25 px-4 pt-[calc(env(safe-area-inset-top)+16px)] pb-28">
        <div className="flex items-start justify-between">
          <div className="text-white drop-shadow">
            <div className="text-[3rem] leading-none font-light tabular-nums">
              {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12 })}
            </div>
            <div className="mt-1 text-[0.95rem] opacity-90">
              {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            </div>
          </div>
          <button
            type="button"
            aria-label="Notifications"
            onClick={() => useNotifications.getState().setCenterOpen(true)}
            className="relative flex h-11 w-11 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur"
          >
            <Bell size={20} />
            {unread > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-black/30" />
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={() => useShell.getState().toggle('search')}
          className="mt-5 flex h-12 w-full items-center gap-2.5 rounded-2xl bg-black/35 px-4 text-left text-white/75 backdrop-blur"
        >
          <Search size={18} /> Search your life…
        </button>
        {pinned.length > 0 && (
          <section className="mt-6">
            <h3 className="mb-1 px-1 text-[0.72rem] font-semibold tracking-wide text-white/70 uppercase">Favourites</h3>
            <div className="grid grid-cols-4 gap-1">
              {pinned.map((app) => (
                <AppTile key={app.id} id={app.id} name={app.name} />
              ))}
            </div>
          </section>
        )}
        {CATEGORY_ORDER.map((category) => {
          const inCategory = apps.filter((a) => a.category === category)
          if (!inCategory.length) return null
          return (
            <section key={category} className="mt-5">
              <h3 className="mb-1 px-1 text-[0.72rem] font-semibold tracking-wide text-white/70 uppercase">
                {category}
              </h3>
              <div className="grid grid-cols-4 gap-1">
                {inCategory.map((app) => (
                  <AppTile key={app.id} id={app.id} name={app.name} />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
