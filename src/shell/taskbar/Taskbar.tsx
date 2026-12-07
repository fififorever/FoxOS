import type { ReactNode } from 'react'
import { Bell, BellOff, Database, HardDrive, Search } from 'lucide-react'
import { useNotifications } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { storage } from '@/os/storage'
import { useShell } from '@/os/ui/shell'
import { useWindows } from '@/os/windows/store'
import { launchApp } from '@/os/launch'
import { cn } from '@/lib/format'
import { FoxLogo } from '../FoxLogo'
import { Clock } from './Clock'
import { TaskbarApps } from './TaskbarApps'

function TrayButton({
  label,
  onClick,
  children,
  ...rest
}: {
  label: string
  onClick: () => void
  children: ReactNode
  'data-tray-toggle'?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="relative flex h-9 items-center gap-2 rounded-lg px-2 text-muted transition hover:bg-hover hover:text-fg"
      {...rest}
    >
      {children}
    </button>
  )
}

export function Taskbar() {
  const settings = useSettings((s) => s.settings)
  const overlay = useShell((s) => s.overlay)
  const toggle = useShell((s) => s.toggle)
  const unread = useNotifications((s) => s.history.filter((n) => !n.read).length)
  const centerOpen = useNotifications((s) => s.centerOpen)
  const floating = settings.taskbarStyle === 'floating'
  const driver = storage()

  return (
    <footer
      className={cn(
        'glass fixed z-[8000] flex items-center bg-surface text-fg',
        floating
          ? 'inset-x-0 bottom-2 mx-auto h-14 w-[min(1280px,calc(100vw-16px))] rounded-2xl px-2 shadow-window'
          : 'inset-x-0 bottom-0 h-[52px] border-t border-line px-2',
      )}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className={cn('flex min-w-0 flex-1 items-center gap-1', settings.taskbarAlign === 'center' && 'justify-center')}
      >
        <div className={cn('flex items-center gap-1', settings.taskbarAlign === 'center' && 'absolute left-2')}>
          <button
            type="button"
            title="Launcher (Ctrl+Space)"
            aria-label="Open launcher"
            data-overlay-toggle
            onClick={() => toggle('launcher')}
            className={cn(
              'flex h-11 w-11 items-center justify-center rounded-xl transition hover:bg-hover',
              overlay === 'launcher' ? 'bg-accent/20 text-accent' : 'text-accent',
            )}
          >
            <FoxLogo size={24} />
          </button>
          <button
            type="button"
            title="Search (Ctrl+K)"
            aria-label="Search"
            data-overlay-toggle
            onClick={() => toggle('search')}
            className={cn(
              'flex h-9 items-center gap-2 rounded-lg px-3 text-[0.8rem] text-faint transition hover:bg-hover hover:text-fg',
              overlay === 'search' && 'bg-hover text-fg',
            )}
          >
            <Search size={15} />
            <span className="hidden xl:inline">Search</span>
          </button>
        </div>
        {settings.taskbarAlign === 'center' ? (
          <TaskbarApps />
        ) : (
          <div className="ml-2">
            <TaskbarApps />
          </div>
        )}
      </div>

      <div className="flex items-center gap-0.5">
        <TrayButton
          label={`Storage: ${driver.description}`}
          onClick={() => launchApp('settings', { section: 'system' })}
        >
          {driver.backend === 'mariadb' ? <Database size={15} /> : <HardDrive size={15} />}
        </TrayButton>
        <TrayButton
          label="Notifications"
          data-tray-toggle
          onClick={() => useNotifications.getState().setCenterOpen(!centerOpen)}
        >
          {settings.doNotDisturb ? <BellOff size={15} /> : <Bell size={15} />}
          {unread > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-accent" />}
        </TrayButton>
        <TrayButton
          label="Calendar and notifications"
          data-tray-toggle
          onClick={() => useNotifications.getState().setCenterOpen(!centerOpen)}
        >
          <span className="text-fg">
            <Clock />
          </span>
        </TrayButton>
        <button
          type="button"
          title="Show desktop (Ctrl+Alt+D)"
          aria-label="Show desktop"
          onClick={() => useWindows.getState().minimizeAll()}
          className="ml-1 h-8 w-1.5 rounded-full bg-line transition hover:bg-accent"
        />
      </div>
    </footer>
  )
}
