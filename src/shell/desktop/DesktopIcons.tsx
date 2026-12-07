import { useEffect, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { ExternalLink, EyeOff, FileText, Folder, Image as ImageIcon, Trash2, type LucideIcon } from 'lucide-react'
import { getApp, isAppAvailable } from '@/os/apps/registry'
import { categoryOf } from '@/os/fs/mime'
import { basename } from '@/os/fs/path'
import { fs, TRASH_PATH, useFsVersion } from '@/os/fs/service'
import {
  dropPathsInto,
  emptyTrash,
  entryMenuItems,
  FOX_PATHS_MIME,
  renameInteractive,
  trashPaths,
} from '@/os/fs/actions'
import { useIconPositions, type Point } from '@/os/desktop/iconPositions'
import { resolvePoint } from '@/os/desktop/positions'
import { launchApp, openPath } from '@/os/launch'
import { useSettings, type IconSize } from '@/os/settings/store'
import { separator, useContextMenu, type MenuItem } from '@/os/ui/contextMenu'
import { cn } from '@/lib/format'
import { AppIcon } from '../ui/AppIcon'

export const DESKTOP_DIR = '/Desktop'
export const ICON_DRAG_MIME = 'application/x-foxos-desktop-icon'

export const CELL: Record<IconSize, { w: number; h: number; icon: number }> = {
  small: { w: 76, h: 80, icon: 34 },
  medium: { w: 92, h: 98, icon: 44 },
  large: { w: 112, h: 120, icon: 56 },
}
const PADDING = 12

export const iconPositionSpace = (area: { width: number; height: number }, size: IconSize) => ({
  width: Math.max(0, area.width - CELL[size].w),
  height: Math.max(0, area.height - CELL[size].h),
})

type DesktopItem = {
  key: string
  label: string
  /** Filesystem path, for folder/file items. */
  path?: string
  appId?: string
  isFolder: boolean
  icon: LucideIcon
  tint: string
}

function itemsFor(shortcuts: string[]): DesktopItem[] {
  const items: DesktopItem[] = []
  for (const key of shortcuts) {
    const [kind, ref] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
    if (kind === 'app') {
      const app = getApp(ref)
      if (app && isAppAvailable(app))
        items.push({ key, label: app.name, appId: app.id, isFolder: false, icon: app.icon, tint: app.tint })
    } else if (fs.exists(ref)) {
      const isTrash = ref === TRASH_PATH
      const full = isTrash && fs.listSync(TRASH_PATH).length > 0
      items.push({
        key,
        label: basename(ref),
        path: ref,
        isFolder: true,
        icon: isTrash ? Trash2 : Folder,
        tint: isTrash ? (full ? '#8a6f63' : '#5f6573') : '#d9873f',
      })
    }
  }
  const files = fs.exists(DESKTOP_DIR) ? fs.listSync(DESKTOP_DIR) : []
  for (const entry of files.sort((a, b) => a.created - b.created)) {
    const category = entry.kind === 'file' ? categoryOf(entry.mime) : null
    items.push({
      key: `fs:${entry.id}`,
      label: entry.name,
      path: entry.path,
      isFolder: entry.kind === 'dir',
      icon: entry.kind === 'dir' ? Folder : category === 'image' ? ImageIcon : FileText,
      tint: entry.kind === 'dir' ? '#d9873f' : category === 'image' ? '#3f9bd9' : '#6b7385',
    })
  }
  return items
}

/** Column-major grid placement for icons that have no saved position. */
function layout(
  items: DesktopItem[],
  saved: Record<string, Point>,
  size: IconSize,
  areaHeight: number,
): Map<string, Point> {
  const cell = CELL[size]
  const rows = Math.max(1, Math.floor((areaHeight - PADDING * 2) / cell.h))
  const taken = new Set<string>()
  const result = new Map<string, Point>()
  const slotKey = (p: Point) => `${Math.round((p.x - PADDING) / cell.w)}:${Math.round((p.y - PADDING) / cell.h)}`
  for (const item of items) {
    const point = saved[item.key]
    if (point) {
      result.set(item.key, point)
      taken.add(slotKey(point))
    }
  }
  let slot = 0
  for (const item of items) {
    if (result.has(item.key)) continue
    let point: Point
    do {
      point = { x: PADDING + Math.floor(slot / rows) * cell.w, y: PADDING + (slot % rows) * cell.h }
      slot++
    } while (taken.has(slotKey(point)))
    taken.add(slotKey(point))
    result.set(item.key, point)
  }
  return result
}

export function snapPoint(point: Point, size: IconSize): Point {
  const cell = CELL[size]
  return {
    x: PADDING + Math.max(0, Math.round((point.x - PADDING) / cell.w)) * cell.w,
    y: PADDING + Math.max(0, Math.round((point.y - PADDING) / cell.h)) * cell.h,
  }
}

type Props = {
  area: { width: number; height: number }
  selected: string[]
  onSelect: (keys: string[]) => void
}

export function DesktopIcons({ area, selected, onSelect }: Props) {
  useFsVersion((s) => s.version)
  const settings = useSettings((s) => s.settings)
  const positions = useIconPositions((s) => s.positions)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const items = itemsFor(settings.desktopShortcuts)
  const space = iconPositionSpace(area, settings.iconSize)
  useEffect(() => useIconPositions.getState().migrate(space), [space.width, space.height])
  const resolved = Object.fromEntries(Object.entries(positions).map(([key, p]) => [key, resolvePoint(p, space)]))
  const placed = layout(items, resolved, settings.iconSize, area.height)
  const cell = CELL[settings.iconSize]

  const open = (item: DesktopItem) => (item.appId ? launchApp(item.appId) : item.path && openPath(item.path))

  const menuFor = (item: DesktopItem): MenuItem[] => {
    const hideShortcut: MenuItem = {
      label: 'Remove from desktop',
      icon: EyeOff,
      action: () =>
        useSettings.getState().update({ desktopShortcuts: settings.desktopShortcuts.filter((k) => k !== item.key) }),
    }
    if (item.key.startsWith('fs:') && item.path) {
      const paths = items.filter((i) => selected.includes(i.key) && i.key.startsWith('fs:')).map((i) => i.path!)
      return entryMenuItems(paths.includes(item.path) ? paths : [item.path])
    }
    if (item.path === TRASH_PATH) {
      return [
        { label: 'Open', icon: ExternalLink, action: () => open(item) },
        { label: 'Empty Trash', icon: Trash2, danger: true, action: () => void emptyTrash() },
        separator,
        hideShortcut,
      ]
    }
    return [{ label: 'Open', icon: ExternalLink, action: () => open(item) }, separator, hideShortcut]
  }

  const onContextMenu = (item: DesktopItem) => (event: ReactMouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (!selected.includes(item.key)) onSelect([item.key])
    useContextMenu.getState().open(event.clientX, event.clientY, menuFor(item))
  }

  const onClick = (item: DesktopItem) => (event: ReactMouseEvent) => {
    event.stopPropagation()
    if (event.ctrlKey || event.metaKey) {
      onSelect(selected.includes(item.key) ? selected.filter((k) => k !== item.key) : [...selected, item.key])
      return
    }
    onSelect([item.key])
    if (settings.openOnSingleClick) open(item)
  }

  const onDragStart = (item: DesktopItem) => (event: DragEvent) => {
    const origin = placed.get(item.key)!
    event.dataTransfer.setData(
      ICON_DRAG_MIME,
      JSON.stringify({ key: item.key, dx: event.clientX - origin.x, dy: event.clientY - origin.y }),
    )
    if (item.key.startsWith('fs:') && item.path) {
      const paths = items
        .filter((i) => selected.includes(i.key) && i.path && i.key.startsWith('fs:'))
        .map((i) => i.path!)
      event.dataTransfer.setData(FOX_PATHS_MIME, JSON.stringify(paths.includes(item.path) ? paths : [item.path]))
    }
    event.dataTransfer.effectAllowed = 'move'
  }

  const onDropOnFolder = (item: DesktopItem) => (event: DragEvent) => {
    setDropTarget(null)
    const raw = event.dataTransfer.getData(FOX_PATHS_MIME)
    if (!raw || !item.path) return
    event.preventDefault()
    event.stopPropagation()
    const paths = (JSON.parse(raw) as string[]).filter((p) => p !== item.path)
    void dropPathsInto(paths, item.path)
  }

  if (!settings.showDesktopIcons) return null

  return (
    <>
      {items.map((item) => {
        const point = placed.get(item.key)!
        const isSelected = selected.includes(item.key)
        const isFsItem = item.key.startsWith('fs:')
        return (
          <button
            key={item.key}
            type="button"
            draggable
            onDragStart={onDragStart(item)}
            onDragOver={(e) => {
              if (item.isFolder && e.dataTransfer.types.includes(FOX_PATHS_MIME)) {
                e.preventDefault()
                setDropTarget(item.key)
              }
            }}
            onDragLeave={() => setDropTarget((k) => (k === item.key ? null : k))}
            onDrop={item.isFolder ? onDropOnFolder(item) : undefined}
            onClick={onClick(item)}
            onDoubleClick={() => !settings.openOnSingleClick && open(item)}
            onContextMenu={onContextMenu(item)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') open(item)
              if (isFsItem && item.path && e.key === 'F2') void renameInteractive(item.path)
              if (isFsItem && item.path && e.key === 'Delete') void trashPaths([item.path])
            }}
            className={cn(
              'absolute flex flex-col items-center gap-1.5 rounded-lg px-1 pt-2 pb-1 outline-none transition-[left,top,background-color] duration-150',
              isSelected ? 'bg-accent/25 ring-1 ring-accent/50' : 'hover:bg-white/8',
              dropTarget === item.key && 'bg-accent/30 ring-2 ring-accent',
            )}
            style={{ left: point.x, top: point.y, width: cell.w - 8 }}
          >
            <AppIcon icon={item.icon} tint={item.tint} size={cell.icon} />
            <span
              className={cn(
                'w-full text-center text-[0.76rem] leading-tight font-medium text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]',
                isSelected ? 'line-clamp-none break-words' : 'line-clamp-2 break-words',
              )}
            >
              {item.label}
            </span>
          </button>
        )
      })}
    </>
  )
}
