import { useEffect, useRef, useState } from 'react'
import { Bell, House, Layers, Search, Plus } from 'lucide-react'
import { cn } from '@/lib/format'
import { afterBoot } from '@/os/boot'
import { useNotifications } from '@/os/notifications/store'
import { useThemeManager } from '@/os/settings/theme'
import { useShell } from '@/os/ui/shell'
import { useWindows } from '@/os/windows/store'
import { DialogHost } from '../overlays/DialogHost'
import { GlobalSearch } from '../overlays/GlobalSearch'
import { Toasts } from '../overlays/Toasts'
import { ActionSheet } from './ActionSheet'
import { HomeScreen } from './HomeScreen'
import { MobileApp } from './MobileApp'
import { MobileNotifications } from './MobileNotifications'
import { Switcher } from './Switcher'
import { useLongPressContextMenu } from './useLongPress'

/**
 * FoxOS on a phone. The window store becomes an app stack: launching an app (from anywhere:
 * the home screen, search, a notification) brings it to the front full screen. Only the app
 * in front is mounted, the way phones suspend background apps.
 */
export function MobileShell() {
  useThemeManager()
  useEffect(afterBoot, [])
  useLongPressContextMenu()

  const focusedId = useWindows((s) => s.focusedId)
  // Every launch or focus raises topZ, even re-launching the app already in front.
  const topZ = useWindows((s) => s.topZ)
  const windowIds = useWindows((s) => s.windows.map((w) => w.id).join(','))
  const unread = useNotifications((s) => s.history.filter((n) => !n.read).length)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [switcher, setSwitcher] = useState(false)

  // Mobile-only CSS (16px inputs, no tap callouts) hangs off this class.
  useEffect(() => {
    document.documentElement.classList.add('fx-mobile')
    return () => document.documentElement.classList.remove('fx-mobile')
  }, [])

  // Any launch focuses a window: show it.
  const lastZ = useRef(topZ)
  useEffect(() => {
    if (focusedId && topZ !== lastZ.current) {
      setActiveId(focusedId)
      setSwitcher(false)
      useNotifications.getState().setCenterOpen(false)
      useShell.getState().close()
    }
    lastZ.current = topZ
  }, [focusedId, topZ])

  // The app in front was closed: back to the home screen.
  useEffect(() => {
    if (activeId && !windowIds.split(',').includes(activeId)) setActiveId(null)
  }, [windowIds, activeId])

  // Going home minimizes the app, like a phone: reopening it always brings it back to the front.
  const home = () => {
    if (activeId) useWindows.getState().minimize(activeId)
    setActiveId(null)
    setSwitcher(false)
  }
  const tabs = [
    { label: 'Home', icon: House, active: !activeId && !switcher, onClick: home },
    { label: 'Create', icon: Plus, active: false, onClick: () => useShell.getState().toggle('search') },
    { label: 'Search', icon: Search, active: false, onClick: () => useShell.getState().toggle('search') },
    {
      label: 'Apps',
      icon: Layers,
      active: switcher,
      onClick: () => setSwitcher((s) => !s),
      badge: windowIds ? windowIds.split(',').length : 0,
    },
    {
      label: 'Alerts',
      icon: Bell,
      active: false,
      onClick: () => useNotifications.getState().setCenterOpen(true),
      dot: unread > 0,
    },
  ]

  return (
    <main
      className="fixed inset-0 flex flex-col overflow-hidden bg-surface-solid"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="relative min-h-0 flex-1">
        {activeId ? <MobileApp id={activeId} onHome={home} /> : <HomeScreen />}
      </div>
      <nav className="relative z-[8450] flex shrink-0 border-t border-line bg-elevated pb-[env(safe-area-inset-bottom)]">
        {tabs.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={t.onClick}
            className={cn(
              'relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[0.68rem]',
              t.active ? 'text-accent' : 'text-muted',
            )}
          >
            <t.icon size={21} />
            {t.label}
            {t.badge ? (
              <span className="absolute top-1.5 left-1/2 ml-2 min-w-4 rounded-full bg-hover px-1 text-[0.62rem] text-fg">
                {t.badge}
              </span>
            ) : null}
            {t.dot && <span className="absolute top-2 left-1/2 ml-2 h-2 w-2 rounded-full bg-accent" />}
          </button>
        ))}
      </nav>
      {switcher && (
        <Switcher
          activeId={activeId}
          onClose={() => setSwitcher(false)}
          onPick={(id) => {
            useWindows.getState().focus(id)
            setActiveId(id)
            setSwitcher(false)
          }}
        />
      )}
      <GlobalSearch />
      <MobileNotifications />
      <Toasts />
      <ActionSheet />
      <DialogHost />
    </main>
  )
}
