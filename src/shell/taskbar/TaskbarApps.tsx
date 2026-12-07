import { Maximize2, Minus, Pin, PinOff, SquarePlus, X } from 'lucide-react'
import { useShallow } from 'zustand/shallow'
import { getApp, isAppAvailable } from '@/os/apps/registry'
import { useSettings } from '@/os/settings/store'
import { separator, useContextMenu, type MenuItem } from '@/os/ui/contextMenu'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { AppIcon } from '../ui/AppIcon'

type TaskbarEntry = { appId: string; windowIds: string[]; titles: string[] }

function useTaskbarEntries(): TaskbarEntry[] {
  const pinned = useSettings((s) => s.settings.pinnedApps)
  const windows = useWindows(useShallow((s) => s.windows.map((w) => `${w.appId}\u0000${w.id}\u0000${w.title}`)))
  const running = new Map<string, TaskbarEntry>()
  for (const row of windows) {
    const [appId, id, title] = row.split('\u0000')
    const entry = running.get(appId) ?? { appId, windowIds: [], titles: [] }
    entry.windowIds.push(id)
    entry.titles.push(title)
    running.set(appId, entry)
  }
  const entries = pinned
    .filter((id) => {
      const app = getApp(id)
      return app && isAppAvailable(app)
    })
    .map((appId) => running.get(appId) ?? { appId, windowIds: [], titles: [] })
  for (const [appId, entry] of running) if (!pinned.includes(appId)) entries.push(entry)
  return entries
}

export function TaskbarApps() {
  const entries = useTaskbarEntries()
  const focusedAppId = useWindows((s) => s.windows.find((w) => w.id === s.focusedId)?.appId)

  const menuFor = (entry: TaskbarEntry): MenuItem[] => {
    const app = getApp(entry.appId)!
    const wm = useWindows.getState()
    const settings = useSettings.getState()
    const pinned = settings.settings.pinnedApps.includes(app.id)
    const hasWindows = entry.windowIds.length > 0
    return [
      {
        label: hasWindows && !app.singleInstance ? 'New window' : 'Open',
        icon: SquarePlus,
        action: () => (hasWindows && app.singleInstance ? wm.focus(entry.windowIds[0]) : wm.launch(app.id)),
      },
      {
        label: 'Minimize',
        icon: Minus,
        disabled: !hasWindows,
        action: () => entry.windowIds.forEach((id) => wm.minimize(id)),
      },
      {
        label: 'Maximize',
        icon: Maximize2,
        disabled: !hasWindows,
        action: () => entry.windowIds.forEach((id) => wm.setMode(id, 'maximized')),
      },
      separator,
      {
        label: pinned ? 'Unpin from taskbar' : 'Pin to taskbar',
        icon: pinned ? PinOff : Pin,
        action: () =>
          settings.update({
            pinnedApps: pinned
              ? settings.settings.pinnedApps.filter((id) => id !== app.id)
              : [...settings.settings.pinnedApps, app.id],
          }),
      },
      separator,
      {
        label: entry.windowIds.length > 1 ? `Close ${entry.windowIds.length} windows` : 'Close',
        icon: X,
        danger: true,
        disabled: !hasWindows,
        action: () => entry.windowIds.forEach((id) => void wm.requestClose(id)),
      },
    ]
  }

  return (
    <div className="flex items-center gap-1">
      {entries.map((entry) => {
        const app = getApp(entry.appId)!
        const running = entry.windowIds.length > 0
        const focused = focusedAppId === entry.appId
        return (
          <button
            key={entry.appId}
            type="button"
            title={running ? entry.titles.join('\n') : app.name}
            aria-label={app.name}
            onClick={() => useWindows.getState().activateFromTaskbar(entry.appId)}
            onContextMenu={(e) => {
              e.preventDefault()
              const rect = e.currentTarget.getBoundingClientRect()
              useContextMenu.getState().open(rect.left, rect.top - 8, menuFor(entry))
            }}
            className={cn(
              'group relative flex h-11 w-11 items-center justify-center rounded-xl transition hover:bg-hover active:scale-95',
              focused && 'bg-hover',
            )}
          >
            <AppIcon appId={entry.appId} size={28} className="transition group-hover:-translate-y-px" />
            <span
              className={cn(
                'absolute bottom-0.5 h-[3px] rounded-full transition-all',
                running ? (focused ? 'w-4 bg-accent' : 'w-1.5 bg-muted') : 'w-0 bg-transparent',
              )}
            />
            {entry.windowIds.length > 1 && (
              <span className="absolute right-1.5 bottom-0.5 h-[3px] w-1 rounded-full bg-muted" />
            )}
          </button>
        )
      })}
    </div>
  )
}
