import { useEffect } from 'react'
import { afterBoot } from '@/os/boot'
import { useGlobalShortcuts } from '@/os/shortcuts'
import { useThemeManager } from '@/os/settings/theme'
import { Desktop } from './desktop/Desktop'
import { AppLauncher } from './overlays/AppLauncher'
import { ContextMenu } from './overlays/ContextMenu'
import { DialogHost } from './overlays/DialogHost'
import { GlobalSearch } from './overlays/GlobalSearch'
import { Toasts } from './overlays/Toasts'
import { NotificationCenter } from './taskbar/NotificationCenter'
import { Taskbar } from './taskbar/Taskbar'
import { WindowManager } from './window/WindowManager'

/** The full FoxOS desktop session: wallpaper, windows, taskbar and overlays. */
export function DesktopShell() {
  useThemeManager()
  useGlobalShortcuts()
  useEffect(afterBoot, [])

  return (
    <main className="animate-fade-in relative h-full w-full overflow-hidden" onContextMenu={(e) => e.preventDefault()}>
      <Desktop />
      <WindowManager />
      <Taskbar />
      <AppLauncher />
      <GlobalSearch />
      <NotificationCenter />
      <Toasts />
      <ContextMenu />
      <DialogHost />
    </main>
  )
}
