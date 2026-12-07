import { commandResults } from '@/os/commands'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownLeft, FileText, Search } from 'lucide-react'
import { useFsVersion, fs } from '@/os/fs/service'
import { openPath } from '@/os/launch'
import { prepareSearch, searchFoxOS, type SearchResult } from '@/os/search/service'
import { useShell } from '@/os/ui/shell'
import { cn, formatDate } from '@/lib/format'
import { useAccount } from '@/os/auth'
import { AppIcon } from '../ui/AppIcon'
import { useOverlayDismiss } from './useOverlayDismiss'

export function GlobalSearch() {
  const open = useShell((s) => s.overlay === 'search')
  return open ? <SearchPanel /> : null
}

/** Most recently modified files, shown before the user types anything. */
function recentFiles(): SearchResult[] {
  if (!fs.exists('/')) return []
  const files: { path: string; name: string; modified: number }[] = []
  const walk = (dir: string) => {
    for (const entry of fs.listSync(dir)) {
      if (entry.path === '/Trash') continue
      if (entry.kind === 'dir') walk(entry.path)
      else files.push(entry)
    }
  }
  walk('/')
  return files
    .sort((a, b) => b.modified - a.modified)
    .slice(0, 5)
    .map((f) => ({
      id: `recent:${f.path}`,
      group: 'Files',
      title: f.name,
      subtitle: `${f.path} · ${formatDate(f.modified)}`,
      icon: FileText,
      open: () => openPath(f.path),
    }))
}

function SearchPanel() {
  const ref = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [ready, setReady] = useState(false)
  const [active, setActive] = useState(0)
  const version = useFsVersion((s) => s.version)
  const account = useAccount((s) => s.user)
  useOverlayDismiss(ref, true)

  // Personal data is loaded lazily; make sure every search provider has its data.
  useEffect(() => void prepareSearch().then(() => setReady(true)), [])
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 120)
    return () => clearTimeout(timer)
  }, [query])

  const results = useMemo(
    () => [
      ...commandResults().filter((c) => !debounced.trim() || c.title.toLowerCase().includes(debounced.toLowerCase())),
      ...(debounced.trim() ? searchFoxOS(debounced) : recentFiles()),
    ],
    [debounced, version, ready, account],
  )

  useEffect(() => setActive(0), [debounced])
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const choose = (result: SearchResult | undefined) => {
    if (!result) return
    useShell.getState().close()
    result.open()
  }

  let lastGroup = ''
  return (
    <div className="fixed inset-0 z-[8700] flex justify-center bg-black/20 pt-[16vh]">
      <div
        ref={ref}
        role="dialog"
        aria-label="FoxOS command palette"
        className="animate-pop-in glass flex h-fit max-h-[60vh] w-[620px] max-w-[calc(100vw-24px)] flex-col rounded-2xl bg-elevated text-fg shadow-window"
      >
        <label className="flex h-14 items-center gap-3 border-b border-line px-4">
          <Search size={18} className="text-accent" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((a) => Math.max(0, Math.min(a + 1, results.length - 1)))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((a) => Math.max(a - 1, 0))
              } else if (e.key === 'Enter') choose(results[active])
            }}
            placeholder="Type a command or search FoxOS"
            className="flex-1 bg-transparent text-[1rem] outline-none placeholder:text-faint"
          />
          <kbd className="rounded bg-hover px-1.5 py-0.5 text-[0.7rem] text-faint">Esc</kbd>
        </label>
        <div ref={listRef} className="min-h-0 overflow-y-auto p-2">
          {debounced.trim() && ready && results.length === 0 && (
            <div className="py-10 text-center text-[0.86rem] text-faint">Nothing in FoxOS matches "{query}"</div>
          )}
          {results.map((result, index) => {
            const header = result.group !== lastGroup ? result.group : null
            lastGroup = result.group
            const Icon = result.icon
            return (
              <div key={result.id}>
                {header && (
                  <div className="px-2 pt-2 pb-1 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">
                    {header}
                  </div>
                )}
                <button
                  type="button"
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(result)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left',
                    active === index && 'bg-accent/15',
                  )}
                >
                  {result.group === 'Apps' && result.appId ? (
                    <AppIcon appId={result.appId} size={28} />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-hover text-muted">
                      <Icon size={15} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.88rem]">{result.title}</span>
                    {result.subtitle && (
                      <span className="block truncate text-[0.74rem] text-faint">{result.subtitle}</span>
                    )}
                  </span>
                  {active === index && <CornerDownLeft size={14} className="text-faint" />}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
