import { useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { Eye, GripHorizontal, LayoutDashboard, LayoutGrid, Monitor, RefreshCw } from 'lucide-react'
import { dropPathsInto, folderMenuItems, FOX_PATHS_MIME, importHostFiles } from '@/os/fs/actions'
import { fs } from '@/os/fs/service'
import { launchApp } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { wallpaperBackground } from '@/os/settings/wallpapers'
import { separator, useContextMenu } from '@/os/ui/contextMenu'
import { useWindows } from '@/os/windows/store'
import { useIconPositions } from '@/os/desktop/iconPositions'
import { resolvePoint } from '@/os/desktop/positions'
import { useWidgetEditor } from '@/os/widgets/store'
import { canUseApp } from '@/os/auth'
import { DESKTOP_DIR, DesktopIcons, ICON_DRAG_MIME, iconPositionSpace, snapPoint } from './DesktopIcons'
import { WidgetLayer } from './WidgetLayer'

/** The wallpaper layer, desktop icons, widgets, and the desktop's own context menu and drop target. */
export function Desktop() {
  const settings = useSettings((s) => s.settings)
  const area = useWindows((s) => s.area)
  const [selected, setSelected] = useState<string[]>([])

  const openMenu = (event: ReactMouseEvent) => {
    event.preventDefault()
    setSelected([])
    const displaySettings = {
      label: 'Display Settings',
      icon: Monitor,
      action: () => launchApp('settings', { section: 'appearance' }),
    }
    useContextMenu.getState().open(event.clientX, event.clientY, [
      ...folderMenuItems(DESKTOP_DIR),
      separator,
      {
        label: 'Refresh',
        icon: RefreshCw,
        action: async () => {
          await fs.load()
          notify({
            title: 'Desktop refreshed',
            message: 'Reloaded the filesystem from storage.',
            icon: 'files',
            duration: 2500,
          })
        },
      },
      { label: 'Arrange Icons', icon: LayoutGrid, action: () => useIconPositions.getState().reset() },
      {
        label: 'Show Desktop Icons',
        icon: Eye,
        checked: settings.showDesktopIcons,
        action: () => useSettings.getState().update({ showDesktopIcons: !settings.showDesktopIcons }),
      },
      separator,
      {
        label: 'Add widget...',
        icon: LayoutDashboard,
        disabled: !canUseApp('widgets'),
        action: () => launchApp('widgets', { section: 'gallery' }),
      },
      {
        label: 'Arrange widgets',
        icon: GripHorizontal,
        disabled: !canUseApp('widgets'),
        checked: useWidgetEditor.getState().editing,
        action: () => useWidgetEditor.getState().setEditing(!useWidgetEditor.getState().editing),
      },
      separator,
      displaySettings,
    ])
  }

  const onDragOver = (event: DragEvent) => {
    const types = event.dataTransfer.types
    if (types.includes(ICON_DRAG_MIME) || types.includes(FOX_PATHS_MIME) || types.includes('Files')) {
      event.preventDefault()
      event.dataTransfer.dropEffect = types.includes('Files') ? 'copy' : 'move'
    }
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    const iconData = event.dataTransfer.getData(ICON_DRAG_MIME)
    if (iconData) {
      // Repositioning a desktop icon.
      const { key, dx, dy } = JSON.parse(iconData) as { key: string; dx: number; dy: number }
      const raw = { x: Math.max(0, event.clientX - dx), y: Math.max(0, event.clientY - dy) }
      const space = iconPositionSpace(area, settings.iconSize)
      const point = resolvePoint(settings.snapToGrid ? snapPoint(raw, settings.iconSize) : raw, space)
      useIconPositions.getState().set(key, { ...point, space })
      return
    }
    const paths = event.dataTransfer.getData(FOX_PATHS_MIME)
    if (paths) {
      void dropPathsInto(JSON.parse(paths) as string[], DESKTOP_DIR)
      return
    }
    if (event.dataTransfer.files.length > 0) void importHostFiles(DESKTOP_DIR, event.dataTransfer.files)
  }

  return (
    <div
      className="absolute inset-0"
      style={{ background: wallpaperBackground(settings.wallpaper, settings.customWallpaper) }}
      onContextMenu={openMenu}
      onClick={() => setSelected([])}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="absolute inset-x-0 top-0" style={{ height: area.height }}>
        <DesktopIcons area={area} selected={selected} onSelect={setSelected} />
        {canUseApp('widgets') && <WidgetLayer />}
      </div>
    </div>
  )
}
