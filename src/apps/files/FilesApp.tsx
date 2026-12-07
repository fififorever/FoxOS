import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  FilePlus,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { pasteInto, useFileClipboard } from '@/os/fs/clipboard'
import {
  attempt,
  createFolder,
  createTextFile,
  dropPathsInto,
  emptyTrash,
  entryMenuItems,
  folderMenuItems,
  FOX_PATHS_MIME,
  importHostFiles,
  isProtected,
  trashPaths,
} from '@/os/fs/actions'
import { basename, dirname, displayPath, isInside, splitPath } from '@/os/fs/path'
import { fs, TRASH_PATH, useFsVersion } from '@/os/fs/service'
import type { Entry } from '@/os/fs/types'
import { kvGet, kvSet } from '@/os/kv'
import { openPath } from '@/os/launch'
import { separator, useContextMenu, type MenuItem } from '@/os/ui/contextMenu'
import { useWindowTitle } from '@/os/windows/context'
import { cn, formatBytes } from '@/lib/format'
import { EmptyState, IconButton } from '@/shell/ui/controls'
import { FileItem } from './FileItem'
import { FilesSidebar } from './FilesSidebar'

export type ViewMode = 'grid' | 'list'
type SortKey = 'name' | 'modified' | 'size' | 'type'
type Sort = { key: SortKey; descending: boolean }

const SORT_LABELS: Record<SortKey, string> = { name: 'Name', modified: 'Date modified', size: 'Size', type: 'Type' }

function sortEntries(entries: Entry[], sort: Sort): Entry[] {
  const direction = sort.descending ? -1 : 1
  return [...entries].sort((a, b) => {
    // Folders always come first, like most file managers.
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1
    let result = 0
    if (sort.key === 'modified') result = a.modified - b.modified
    else if (sort.key === 'size') result = a.size - b.size
    else if (sort.key === 'type') result = a.mime.localeCompare(b.mime)
    if (result === 0) result = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    return result * direction
  })
}

/** Recursive search below a folder. */
function searchBelow(dir: string, query: string): Entry[] {
  const q = query.toLowerCase()
  return fs.search(q, 500).filter((e) => isInside(e.path, dir) && e.path !== dir)
}

export function FilesApp({ params }: AppProps) {
  const version = useFsVersion((s) => s.version)
  const [history, setHistory] = useState({ stack: [typeof params.path === 'string' ? params.path : '/'], index: 0 })
  const path = history.stack[history.index]
  const [selected, setSelected] = useState<string[]>([])
  const [anchor, setAnchor] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<ViewMode>(() => kvGet('files.view', 'grid'))
  const [sort, setSort] = useState<Sort>(() => kvGet('files.sort', { key: 'name', descending: false }))
  const [dropActive, setDropActive] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const clipboard = useFileClipboard()

  useWindowTitle(path === '/' ? 'Home' : basename(path))

  const navigate = (target: string) => {
    if (target === path) return
    setHistory((h) => ({ stack: [...h.stack.slice(0, h.index + 1), target], index: h.index + 1 }))
    setSelected([])
    setQuery('')
  }

  // A launch with a new path (e.g. from search or "open" in the terminal) navigates this window.
  useEffect(() => {
    if (typeof params.path === 'string') navigate(params.path)
  }, [params.path])

  // If the current folder disappears (deleted/moved elsewhere), fall back to the nearest parent.
  useEffect(() => {
    if (!fs.exists(path)) {
      let parent = dirname(path)
      while (!fs.exists(parent)) parent = dirname(parent)
      navigate(parent)
    }
  }, [version, path])

  const entries = useMemo(() => {
    if (!fs.exists(path)) return []
    const list = query.trim() ? searchBelow(path, query.trim()) : fs.listSync(path)
    return sortEntries(list, sort)
  }, [path, query, sort, version])

  useEffect(() => {
    setSelected((current) => current.filter((p) => fs.exists(p)))
  }, [version])

  const updateView = (next: ViewMode) => {
    setView(next)
    kvSet('files.view', next)
  }
  const updateSort = (next: Sort) => {
    setSort(next)
    kvSet('files.sort', next)
  }

  const inTrash = isInside(path, TRASH_PATH)

  const select = (entry: Entry, event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    if (event.shiftKey && anchor) {
      const paths = entries.map((e) => e.path)
      const [a, b] = [paths.indexOf(anchor), paths.indexOf(entry.path)].sort((x, y) => x - y)
      setSelected(paths.slice(a, b + 1))
      return
    }
    if (event.ctrlKey || event.metaKey) {
      setSelected((s) => (s.includes(entry.path) ? s.filter((p) => p !== entry.path) : [...s, entry.path]))
    } else {
      setSelected([entry.path])
    }
    setAnchor(entry.path)
  }

  const open = (entry: Entry) => (entry.kind === 'dir' ? navigate(entry.path) : openPath(entry.path))

  const commitRename = async (entry: Entry, name: string) => {
    setRenaming(null)
    const trimmed = name.trim()
    if (!trimmed || trimmed === entry.name) return
    const result = await attempt(() => fs.rename(entry.path, trimmed))
    if (result) setSelected([result])
  }

  const sortMenu = (x: number, y: number) => {
    const items: MenuItem[] = (Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({
      label: SORT_LABELS[key],
      checked: sort.key === key,
      action: () => updateSort({ ...sort, key }),
    }))
    items.push(separator, {
      label: 'Descending',
      checked: sort.descending,
      action: () => updateSort({ ...sort, descending: !sort.descending }),
    })
    useContextMenu.getState().open(x, y, items)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (renaming || (event.target as HTMLElement).tagName === 'INPUT') return
    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    const handled = () => {
      event.preventDefault()
      event.stopPropagation()
    }
    if (mod && key === 'a') {
      handled()
      setSelected(entries.map((e) => e.path))
    } else if (mod && key === 'c' && selected.length) {
      handled()
      clipboard.set(selected, 'copy')
    } else if (mod && key === 'x' && selected.length) {
      handled()
      clipboard.set(
        selected.filter((p) => !isProtected(p)),
        'cut',
      )
    } else if (mod && key === 'v') {
      handled()
      void attempt(() => pasteInto(path)).then((pasted) => pasted && setSelected(pasted))
    } else if (key === 'delete' && selected.length) {
      handled()
      void trashPaths(selected)
    } else if (key === 'f2' && selected.length === 1 && !isProtected(selected[0])) {
      handled()
      setRenaming(selected[0])
    } else if (key === 'enter' && selected.length === 1) {
      handled()
      const entry = entries.find((e) => e.path === selected[0])
      if (entry) open(entry)
    } else if (key === 'backspace' || (event.altKey && key === 'arrowup')) {
      handled()
      if (path !== '/') navigate(dirname(path))
    } else if (event.altKey && key === 'arrowleft') {
      handled()
      goBack()
    } else if (event.altKey && key === 'arrowright') {
      handled()
      goForward()
    } else if (key === 'escape') {
      setSelected([])
    }
  }

  const goBack = () => history.index > 0 && setHistory((h) => ({ ...h, index: h.index - 1 }))
  const goForward = () => history.index < history.stack.length - 1 && setHistory((h) => ({ ...h, index: h.index + 1 }))

  const acceptsDrop = (event: DragEvent) =>
    event.dataTransfer.types.includes(FOX_PATHS_MIME) || event.dataTransfer.types.includes('Files')

  const onDropIntoFolder = (dir: string) => (event: DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setDropActive(false)
    const raw = event.dataTransfer.getData(FOX_PATHS_MIME)
    if (raw) void dropPathsInto(JSON.parse(raw) as string[], dir, event.ctrlKey || event.altKey)
    else if (event.dataTransfer.files.length) void importHostFiles(dir, event.dataTransfer.files)
  }

  const itemProps = (entry: Entry) => ({
    entry,
    showPath: !!query,
    selected: selected.includes(entry.path),
    cut: clipboard.mode === 'cut' && clipboard.paths.includes(entry.path),
    renaming: renaming === entry.path,
    onSelect: select,
    onOpen: open,
    onRename: commitRename,
    onCancelRename: () => setRenaming(null),
    onContextMenu: (e: ReactMouseEvent) => {
      const paths = selected.includes(entry.path) ? selected : [entry.path]
      if (!selected.includes(entry.path)) setSelected([entry.path])
      useContextMenu.getState().open(e.clientX, e.clientY, entryMenuItems(paths, { onRename: setRenaming }))
    },
    dragPaths: () => (selected.includes(entry.path) ? selected : [entry.path]),
    onDropInto: entry.kind === 'dir' ? onDropIntoFolder(entry.path) : undefined,
  })

  const selectionSize = selected.reduce((sum, p) => sum + (fs.exists(p) ? fs.sizeOf(p) : 0), 0)
  const crumbs = splitPath(path)

  return (
    <div className="flex h-full" onKeyDown={onKeyDown}>
      <FilesSidebar current={path} onNavigate={navigate} onDrop={onDropIntoFolder} />

      <div className="flex min-w-0 flex-1 flex-col">
        <label className="hidden shrink-0 items-center gap-2 border-b border-line px-3 py-2 text-sm text-muted @max-2xl/app:flex">
          <FolderOpen size={16} />
          <span>Folder</span>
          <select
            aria-label="Folder"
            value={path}
            onChange={(event) => navigate(event.target.value)}
            className="min-w-0 flex-1 rounded-lg bg-input px-3 py-2 text-fg"
          >
            {!['/', '/Desktop', '/Documents', '/Downloads', '/Pictures', '/Music', TRASH_PATH].includes(path) && (
              <option value={path}>{displayPath(path)}</option>
            )}
            {['/', '/Desktop', '/Documents', '/Downloads', '/Pictures', '/Music', TRASH_PATH].map((place) => (
              <option key={place} value={place}>
                {place === '/' ? 'All files' : basename(place)}
              </option>
            ))}
          </select>
        </label>
        <div className="fx-files-toolbar flex shrink-0 flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
          <IconButton aria-label="Back" title="Back (Alt+←)" disabled={history.index === 0} onClick={goBack}>
            <ArrowLeft size={16} />
          </IconButton>
          <IconButton
            aria-label="Forward"
            title="Forward (Alt+→)"
            disabled={history.index >= history.stack.length - 1}
            onClick={goForward}
          >
            <ArrowRight size={16} />
          </IconButton>
          <IconButton
            aria-label="Up"
            title="Up (Backspace)"
            disabled={path === '/'}
            onClick={() => navigate(dirname(path))}
          >
            <ArrowUp size={16} />
          </IconButton>

          <nav
            aria-label="Breadcrumbs"
            className="mx-1 flex h-8 min-w-0 flex-1 items-center overflow-hidden rounded-lg bg-input px-1 ring-1 ring-line @max-2xl/app:order-first @max-2xl/app:basis-full"
          >
            <button
              type="button"
              onClick={() => navigate('/')}
              className="shrink-0 rounded px-1.5 py-0.5 text-[0.82rem] text-muted hover:bg-hover hover:text-fg"
            >
              FoxOS
            </button>
            {crumbs.map((part, i) => {
              const target = '/' + crumbs.slice(0, i + 1).join('/')
              return (
                <span key={target} className="flex min-w-0 items-center">
                  <span className="px-0.5 text-faint">/</span>
                  <button
                    type="button"
                    onClick={() => navigate(target)}
                    onDragOver={(e) => acceptsDrop(e) && e.preventDefault()}
                    onDrop={onDropIntoFolder(target)}
                    className={cn(
                      'truncate rounded px-1.5 py-0.5 text-[0.82rem] hover:bg-hover',
                      i === crumbs.length - 1 ? 'font-medium text-fg' : 'text-muted',
                    )}
                  >
                    {part}
                  </button>
                </span>
              )
            })}
          </nav>

          <label className="flex h-9 w-44 min-w-24 items-center gap-1.5 rounded-lg bg-input px-2 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60 @max-2xl/app:flex-1">
            <Search size={14} className="shrink-0 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
              placeholder={`Search ${path === '/' ? 'FoxOS' : basename(path)}`}
              className="min-w-0 flex-1 bg-transparent text-[0.82rem] outline-none placeholder:text-faint"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="text-faint hover:text-fg"
              >
                <X size={13} />
              </button>
            )}
          </label>

          <div className="mx-1 h-5 w-px bg-line" />
          {!inTrash && (
            <>
              <IconButton
                aria-label="New folder"
                title="New folder"
                onClick={() => void createFolder(path).then((p) => p && setSelected([p]))}
              >
                <FolderPlus size={16} />
              </IconButton>
              <IconButton
                aria-label="New text file"
                title="New text file"
                onClick={() => void createTextFile(path).then((p) => p && setSelected([p]))}
              >
                <FilePlus size={16} />
              </IconButton>
            </>
          )}
          <IconButton
            aria-label="Sort"
            title={`Sort by ${SORT_LABELS[sort.key].toLowerCase()}`}
            onClick={(e) => sortMenu(e.clientX, e.clientY + 12)}
          >
            <ArrowUpDown size={16} />
          </IconButton>
          <IconButton
            aria-label="Grid view"
            title="Grid view"
            active={view === 'grid'}
            onClick={() => updateView('grid')}
          >
            <LayoutGrid size={16} />
          </IconButton>
          <IconButton
            aria-label="List view"
            title="List view"
            active={view === 'list'}
            onClick={() => updateView('list')}
          >
            <List size={16} />
          </IconButton>
        </div>

        {inTrash && path === TRASH_PATH && (
          <div className="flex items-center justify-between border-b border-line bg-hover px-3 py-1.5 text-[0.8rem] text-muted">
            <span>Items in the Trash can be restored or deleted permanently.</span>
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={() => void emptyTrash()}
              className="flex items-center gap-1 rounded-md px-2 py-0.5 text-red-400 hover:bg-hover disabled:opacity-40"
            >
              <Trash2 size={13} /> Empty Trash
            </button>
          </div>
        )}

        <div
          ref={contentRef}
          tabIndex={0}
          className={cn(
            'relative min-h-0 flex-1 overflow-auto outline-none',
            dropActive && 'bg-accent/5 ring-2 ring-accent/40 ring-inset',
          )}
          onClick={(e) => e.target === e.currentTarget && setSelected([])}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setSelected([])
            useContextMenu
              .getState()
              .open(
                e.clientX,
                e.clientY,
                inTrash
                  ? [{ label: 'Empty Trash', icon: Trash2, danger: true, action: () => void emptyTrash() }]
                  : folderMenuItems(path),
              )
          }}
          onDragOver={(e) => {
            if (!acceptsDrop(e)) return
            e.preventDefault()
            setDropActive(true)
          }}
          onDragLeave={(e) => e.currentTarget === e.target && setDropActive(false)}
          onDrop={onDropIntoFolder(path)}
        >
          {entries.length === 0 ? (
            query ? (
              <EmptyState
                icon={<Search size={28} />}
                title="No matches"
                hint={`Nothing below ${displayPath(path)} matches "${query}".`}
              />
            ) : (
              <EmptyState
                icon={<FolderOpen size={30} />}
                title={inTrash ? 'Trash is empty' : 'This folder is empty'}
                hint={inTrash ? undefined : 'Right-click to create something, or drop files here from your computer.'}
              />
            )
          ) : view === 'grid' ? (
            <div
              className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1 p-3"
              onClick={(e) => e.target === e.currentTarget && setSelected([])}
            >
              {entries.map((entry) => (
                <FileItem key={entry.id} view="grid" {...itemProps(entry)} />
              ))}
            </div>
          ) : (
            <table className="w-full table-fixed border-separate border-spacing-0 text-[0.82rem]">
              <thead className="sticky top-0 z-10 bg-surface-solid text-left text-[0.74rem] text-faint">
                <tr>
                  {(['name', 'modified', 'size', 'type'] as SortKey[]).map((key) => (
                    <th
                      key={key}
                      className={cn('border-b border-line px-3 py-1.5 font-medium', key === 'name' ? 'w-[48%]' : '')}
                    >
                      <button
                        type="button"
                        className="flex items-center gap-1 hover:text-fg"
                        onClick={() => updateSort({ key, descending: sort.key === key ? !sort.descending : false })}
                      >
                        {SORT_LABELS[key]}
                        {sort.key === key && <Check size={11} className={sort.descending ? 'rotate-180' : ''} />}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <FileItem key={entry.id} view="list" {...itemProps(entry)} />
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex h-7 items-center justify-between border-t border-line px-3 text-[0.74rem] text-faint">
          <span>
            {entries.length} item{entries.length === 1 ? '' : 's'}
            {selected.length > 0 && ` · ${selected.length} selected (${formatBytes(selectionSize)})`}
          </span>
          {clipboard.paths.length > 0 && (
            <span>
              {clipboard.paths.length} item{clipboard.paths.length === 1 ? '' : 's'} on clipboard ({clipboard.mode})
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
