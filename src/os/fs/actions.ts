import {
  ClipboardPaste,
  Copy,
  ExternalLink,
  FilePlus,
  FolderPlus,
  Info,
  Pencil,
  RotateCcw,
  Scissors,
  Trash2,
} from 'lucide-react'
import { appsThatOpen } from '../apps/registry'
import { launchApp, openPath, openWith } from '../launch'
import { notify } from '../notifications/store'
import { dialogs } from '../ui/dialogs'
import { separator, type MenuItem } from '../ui/contextMenu'
import { pasteInto, useFileClipboard } from './clipboard'
import { categoryOf } from './mime'
import { basename, dirname, isInside, joinPath } from './path'
import { fs, SYSTEM_FOLDERS, TRASH_PATH } from './service'
import { FsError } from './types'

/** Runs a filesystem operation and reports failures as notifications. */
export async function attempt<T>(operation: () => Promise<T>): Promise<T | undefined> {
  try {
    return await operation()
  } catch (error) {
    const message = error instanceof FsError || error instanceof Error ? error.message : String(error)
    notify({ title: 'Files', message, icon: 'files', tone: 'error' })
    return undefined
  }
}

export function isProtected(path: string): boolean {
  return path === '/' || (dirname(path) === '/' && SYSTEM_FOLDERS.includes(basename(path)))
}

export async function createFolder(dir: string): Promise<string | undefined> {
  const name = await dialogs.prompt('New folder', {
    defaultValue: fs.uniqueName(dir, 'New Folder'),
    confirmLabel: 'Create',
  })
  if (!name) return undefined
  const path = joinPath(dir, name.trim())
  return attempt(async () => {
    await fs.mkdir(path)
    return path
  })
}

export async function createTextFile(dir: string): Promise<string | undefined> {
  const name = await dialogs.prompt('New text file', {
    defaultValue: fs.uniqueName(dir, 'Untitled.txt'),
    confirmLabel: 'Create',
  })
  if (!name) return undefined
  const path = joinPath(dir, name.trim())
  return attempt(async () => {
    if (fs.exists(path)) throw new FsError('EEXIST', `"${name}" already exists`)
    await fs.write(path, '')
    return path
  })
}

export async function renameInteractive(path: string): Promise<string | undefined> {
  const current = basename(path)
  const name = await dialogs.prompt('Rename', { defaultValue: current, confirmLabel: 'Rename' })
  if (!name || name.trim() === current) return undefined
  return attempt(() => fs.rename(path, name.trim()))
}

/** Moves items to the Trash (or deletes them permanently if they are already there). */
export async function trashPaths(paths: string[]): Promise<void> {
  const deletable = paths.filter((p) => !isProtected(p))
  if (deletable.length === 0) return
  const permanent = deletable.every((p) => isInside(p, TRASH_PATH))
  if (permanent) {
    const ok = await dialogs.confirm(
      `Delete ${deletable.length === 1 ? `"${basename(deletable[0])}"` : `${deletable.length} items`} permanently?`,
      {
        message: 'This cannot be undone.',
        confirmLabel: 'Delete',
        danger: true,
      },
    )
    if (!ok) return
    for (const path of deletable) await attempt(() => fs.delete(path))
    return
  }
  const trashed: string[] = []
  for (const path of deletable) {
    const ok = await attempt(async () => {
      await fs.trash(path)
      return true
    })
    if (ok) trashed.push(basename(path))
  }
  if (trashed.length === 0) return
  notify({
    title: 'Moved to Trash',
    message: trashed.length === 1 ? trashed[0] : `${trashed.length} items`,
    icon: 'files',
    action: {
      label: 'Undo',
      run: () => {
        for (const entry of fs.listSync(TRASH_PATH)) {
          if (entry.trashedFrom && deletable.includes(entry.trashedFrom)) void attempt(() => fs.restore(entry.path))
        }
      },
    },
  })
}

export async function emptyTrash(): Promise<void> {
  const count = fs.listSync(TRASH_PATH).length
  if (count === 0) return
  const ok = await dialogs.confirm('Empty Trash?', {
    message: `${count} item${count === 1 ? '' : 's'} will be permanently deleted.`,
    confirmLabel: 'Empty Trash',
    danger: true,
  })
  if (!ok) return
  await attempt(() => fs.emptyTrash())
  notify({ title: 'Trash emptied', icon: 'files' })
}

export function showProperties(path: string): void {
  launchApp('properties', { path })
}

/** Writes files dropped from the host computer into a FoxOS folder. */
export async function importHostFiles(dir: string, files: FileList | File[]): Promise<number> {
  let count = 0
  for (const file of Array.from(files)) {
    const name = fs.uniqueName(dir, file.name)
    const ok = await attempt(async () => {
      await fs.write(joinPath(dir, name), file.type.startsWith('text/') || file.type === '' ? await file.text() : file)
      return true
    })
    if (ok) count++
  }
  if (count > 0)
    notify({
      title: 'Files imported',
      message: `${count} file${count === 1 ? '' : 's'} added to ${dir === '/' ? 'Home' : basename(dir)}`,
      icon: 'files',
      tone: 'success',
    })
  return count
}

/** Context-menu entries for one or more selected filesystem entries. */
export function entryMenuItems(paths: string[], options: { onRename?: (path: string) => void } = {}): MenuItem[] {
  const single = paths.length === 1 ? fs.stat(paths[0]) : undefined
  const inTrash = paths.every((p) => isInside(p, TRASH_PATH) && p !== TRASH_PATH)
  const anyProtected = paths.some(isProtected)
  const items: MenuItem[] = [
    { label: 'Open', icon: ExternalLink, disabled: !single, action: () => single && openPath(single.path) },
  ]

  if (single?.kind === 'file') {
    for (const app of appsThatOpen(categoryOf(single.mime))) {
      items.push({ label: `Open with ${app.name}`, icon: app.icon, action: () => openWith(app.id, single.path) })
    }
  }
  if (single?.kind === 'dir' && single.path === TRASH_PATH) {
    items.push({ label: 'Empty Trash', icon: Trash2, danger: true, action: () => void emptyTrash() })
  }
  items.push(separator)
  if (inTrash) {
    items.push({
      label: 'Restore',
      icon: RotateCcw,
      action: () => paths.forEach((p) => void attempt(() => fs.restore(p))),
    })
  }
  items.push(
    {
      label: 'Rename',
      icon: Pencil,
      shortcut: 'F2',
      disabled: !single || anyProtected,
      action: () => single && (options.onRename ? options.onRename(single.path) : void renameInteractive(single.path)),
    },
    { label: 'Copy', icon: Copy, shortcut: 'Ctrl+C', action: () => useFileClipboard.getState().set(paths, 'copy') },
    {
      label: 'Cut',
      icon: Scissors,
      shortcut: 'Ctrl+X',
      disabled: anyProtected,
      action: () => useFileClipboard.getState().set(paths, 'cut'),
    },
  )
  if (single?.kind === 'dir') {
    items.push({
      label: 'Paste into folder',
      icon: ClipboardPaste,
      disabled: useFileClipboard.getState().paths.length === 0,
      action: () => void attempt(() => pasteInto(single.path)),
    })
  }
  items.push(
    separator,
    {
      label: inTrash ? 'Delete permanently' : 'Move to Trash',
      icon: Trash2,
      shortcut: 'Del',
      danger: true,
      disabled: anyProtected,
      action: () => void trashPaths(paths),
    },
    separator,
    { label: 'Properties', icon: Info, disabled: !single, action: () => single && showProperties(single.path) },
  )
  return items
}

/** Context-menu entries for empty space inside a folder (Files window or desktop). */
export function folderMenuItems(dir: string): MenuItem[] {
  const canPaste = useFileClipboard.getState().paths.length > 0
  return [
    { label: 'New Folder', icon: FolderPlus, action: () => void createFolder(dir) },
    { label: 'New Text File', icon: FilePlus, action: () => void createTextFile(dir) },
    separator,
    {
      label: 'Paste',
      icon: ClipboardPaste,
      shortcut: 'Ctrl+V',
      disabled: !canPaste,
      action: () => void attempt(() => pasteInto(dir)),
    },
  ]
}

/** Drag-and-drop payload used for moving FoxOS files between windows and the desktop. */
export const FOX_PATHS_MIME = 'application/x-foxos-paths'

export async function dropPathsInto(paths: string[], dir: string, copy = false): Promise<void> {
  for (const path of paths) {
    if (path === dir || dirname(path) === dir) continue
    if (dir === TRASH_PATH || isInside(dir, TRASH_PATH)) {
      await trashPaths([path])
      continue
    }
    await attempt(() => (copy ? fs.copy(path, dir) : fs.move(path, joinPath(dir, fs.uniqueName(dir, basename(path))))))
  }
}
