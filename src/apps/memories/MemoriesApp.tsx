import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { BookHeart, ExternalLink, Landmark, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { fs, useFsVersion } from '@/os/fs/service'
import { categoryOf } from '@/os/fs/mime'
import { notify } from '@/os/notifications/store'
import type { Memory } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { journalStore, memoryStore, museumStore, projectStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { launchApp } from '@/os/launch'
import { formatDay, fromDateString } from '@/lib/dates'
import { uid } from '@/lib/id'
import { Button, EmptyState } from '@/shell/ui/controls'
import { Chip, SearchField, StarRating } from '@/shell/ui/personal'
import { MemoryEditor } from './MemoryEditor'
import { pickMemory } from './roulette'
import { SurpriseOverlay } from './SurpriseOverlay'

async function addToMuseum(memory: Memory) {
  await museumStore.load()
  const exhibits = museumStore.getState().items
  let exhibitId: string | undefined
  if (exhibits.length === 0) {
    const title = await dialogs.prompt('Create a collection', {
      message: 'Give your first collection a name.',
      defaultValue: 'Moments',
      confirmLabel: 'Create',
    })
    if (!title) return
    exhibitId = museumStore.create({ title: title.trim() }).id
  } else {
    exhibitId = (
      await dialogs.pick(
        'Add to collection',
        exhibits.map((e) => ({
          id: e.id,
          label: e.title,
          detail: `${e.items.length} item${e.items.length === 1 ? '' : 's'}`,
        })),
      )
    )?.[0]
  }
  if (!exhibitId) return
  const exhibit = museumStore.get(exhibitId)!
  if (exhibit.items.some((i) => i.kind === 'memory' && i.memoryId === memory.id)) {
    notify({ title: 'Already in the collection', message: exhibit.title, icon: 'museum' })
    return
  }
  museumStore.update(exhibitId, (e) => ({
    items: [...e.items, { id: uid(), kind: 'memory', memoryId: memory.id, caption: '', added: Date.now() }],
  }))
  notify({
    title: 'Added to collection',
    message: `${memory.title || 'Memory'} is now in "${exhibit.title}"`,
    icon: 'museum',
    action: { label: 'Open', run: () => launchApp('museum', { id: exhibitId! }) },
  })
}

function MemoryCard({
  memory,
  onOpen,
  onMenu,
}: {
  memory: Memory
  onOpen: () => void
  onMenu: (e: ReactMouseEvent) => void
}) {
  const cover = memory.images.find((p) => fs.exists(p) && categoryOf(fs.stat(p)!.mime) === 'image')
  return (
    <button
      type="button"
      onClick={onOpen}
      onContextMenu={onMenu}
      className="group flex flex-col overflow-hidden rounded-2xl bg-hover/60 text-left ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-accent/50"
    >
      {cover ? (
        <img src={fs.readSync(cover)} alt="" className="h-36 w-full object-cover" />
      ) : (
        <div className="flex h-20 items-center justify-center bg-gradient-to-br from-accent/15 to-transparent text-accent/60">
          <BookHeart size={26} />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <span className="line-clamp-2 text-[0.92rem] font-semibold">{memory.title || 'Untitled memory'}</span>
        </div>
        <span className="text-[0.74rem] text-faint">
          {formatDay(memory.date, { month: 'short', day: 'numeric', year: 'numeric' })}
        </span>
        {memory.description && <span className="line-clamp-3 text-[0.8rem] text-muted">{memory.description}</span>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span className="truncate text-[0.72rem] text-faint">{memory.tags.map((t) => `#${t}`).join(' ')}</span>
          <span className="shrink-0 scale-75 origin-right">
            <StarRating value={memory.importance} />
          </span>
        </div>
      </div>
    </button>
  )
}

export function MemoriesApp({ windowId, params }: AppProps) {
  useFsVersion((s) => s.version)
  const memories = useRecords(memoryStore)
  const loaded = memoryStore((s) => s.loaded)
  useRecords(projectStore)
  useRecords(journalStore)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [surprise, setSurprise] = useState<Memory | null>(null)
  const lastSurprise = useRef<string | null>(null)

  const active = memories.find((m) => m.id === activeId) ?? null
  useWindowTitle(active ? `${active.title || 'Untitled memory'} · Memories` : 'Memories')

  const createMemory = () => setActiveId(memoryStore.create().id)

  useEffect(() => {
    if (!loaded) return
    if (params.new) {
      createMemory()
      useWindows.getState().updateParams(windowId, { new: undefined })
    } else if (typeof params.id === 'string' && memoryStore.get(params.id)) {
      setActiveId(params.id)
      setSurprise(null)
    }
  }, [loaded, params.new, params.id])

  const allTags = useMemo(() => [...new Set(memories.flatMap((m) => m.tags))].sort(), [memories])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const visible = memories
      .filter(
        (m) =>
          (!tagFilter || m.tags.includes(tagFilter)) &&
          (!q || [m.title, m.description, m.location, ...m.people, ...m.tags].join(' ').toLowerCase().includes(q)),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)
    const byMonth = new Map<string, Memory[]>()
    for (const m of visible) {
      const key = m.date.slice(0, 7)
      byMonth.set(key, [...(byMonth.get(key) ?? []), m])
    }
    return Array.from(byMonth)
  }, [memories, query, tagFilter])

  const deleteMemory = async (memory: Memory) => {
    const ok = await dialogs.confirm(`Delete "${memory.title || 'this memory'}"?`, {
      message: 'The memory is removed. Its images stay in Files.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    memoryStore.remove(memory.id)
    if (activeId === memory.id) setActiveId(null)
  }

  const surpriseMe = () => {
    const memory = pickMemory(memories, lastSurprise.current)
    lastSurprise.current = memory?.id ?? null
    setSurprise(memory)
  }

  const cardMenu = (memory: Memory) =>
    contextMenuHandler(() => [
      { label: 'Open', icon: ExternalLink, action: () => setActiveId(memory.id) },
      { label: 'Add to collection', icon: Landmark, action: () => void addToMuseum(memory) },
      separator,
      { label: 'Delete', icon: Trash2, danger: true, action: () => void deleteMemory(memory) },
    ])

  const overlay = surprise && (
    <SurpriseOverlay
      memory={surprise}
      onAnother={surpriseMe}
      onClose={() => setSurprise(null)}
      onOpen={() => {
        setActiveId(surprise.id)
        setSurprise(null)
      }}
    />
  )

  if (active) {
    return (
      <div className="relative flex h-full">
        <MemoryEditor memory={active} onBack={() => setActiveId(null)} onDelete={() => void deleteMemory(active)} />
        {overlay}
      </div>
    )
  }

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Search memories, people, places"
          className="w-72 @max-2xl/app:w-full @max-2xl/app:basis-full"
        />
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {allTags.map((tag) => (
            <Chip key={tag} active={tagFilter === tag} onClick={() => setTagFilter(tagFilter === tag ? null : tag)}>
              #{tag}
            </Chip>
          ))}
        </div>
        <Button disabled={memories.length === 0} onClick={surpriseMe} title="Memory Roulette">
          <Sparkles size={14} /> Surprise me
        </Button>
        <Button variant="primary" onClick={createMemory}>
          <Plus size={14} /> New memory
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {loaded && memories.length === 0 ? (
          <EmptyState
            icon={<BookHeart size={32} />}
            title="No memories yet"
            hint="Your important moments will live here."
            action={{ label: 'Create memory', onClick: createMemory }}
          />
        ) : groups.length === 0 ? (
          <EmptyState icon={<BookHeart size={28} />} title="No matching memories" />
        ) : (
          groups.map(([month, items]) => (
            <section key={month} className="mb-7">
              <h2 className="mb-3 text-[0.78rem] font-semibold tracking-[0.15em] text-faint uppercase">
                {fromDateString(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
                {items.map((memory) => (
                  <MemoryCard
                    key={memory.id}
                    memory={memory}
                    onOpen={() => setActiveId(memory.id)}
                    onMenu={cardMenu(memory)}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      <div className="border-t border-line px-3 py-1.5 text-[0.72rem] text-faint">
        {memories.length} memor{memories.length === 1 ? 'y' : 'ies'}
      </div>
      {overlay}
    </div>
  )
}
