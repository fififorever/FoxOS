import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { BookHeart, BookOpen, ExternalLink, FileDown, FolderKanban, PenLine, Plus, Trash2 } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { launchApp } from '@/os/launch'
import type { JournalEntry } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import {
  exportMarkdown,
  journalMarkdown,
  logProjectActivity,
  memoryFromJournal,
  pickFiles,
  pickProject,
} from '@/os/personal/services'
import { journalStore, projectStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { formatDay, relativeDay, today } from '@/lib/dates'
import { cn } from '@/lib/format'
import { Button, EmptyState, IconButton } from '@/shell/ui/controls'
import {
  AttachmentStrip,
  Chip,
  Field,
  ListItem,
  ListPane,
  RecordChip,
  SearchField,
  TagInput,
} from '@/shell/ui/personal'
import { JournalCalendar } from './JournalCalendar'
import { MOODS, moodEmoji } from './moods'
import { MobileBack } from '@/shell/ui/MobileTabs'

export function JournalApp({ windowId, params }: AppProps) {
  const entries = useRecords(journalStore)
  const loaded = journalStore((s) => s.loaded)
  useRecords(projectStore) // project chips need project names
  const [activeId, setActiveId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [dayFilter, setDayFilter] = useState<string | null>(null)

  const active = entries.find((e) => e.id === activeId) ?? null
  useWindowTitle(
    active
      ? `${active.title || formatDay(active.date, { month: 'short', day: 'numeric', year: 'numeric' })} · Journal`
      : 'Journal',
  )

  const createEntry = (date = today(), projectId: string | null = null) => {
    const entry = journalStore.create({ date, projectId })
    if (projectId) logProjectActivity(projectId, 'Journal entry written')
    setActiveId(entry.id)
    useWindows.getState().updateParams(windowId, { id: entry.id })
    setDayFilter(null)
    setQuery('')
    setTagFilter(null)
    return entry
  }

  // Launch parameters: open an entry, create a new one, or jump to a date. One-shot params are consumed.
  useEffect(() => {
    if (!loaded) return
    if (params.new) {
      createEntry(today(), typeof params.projectId === 'string' ? params.projectId : null)
      useWindows.getState().updateParams(windowId, { new: undefined, projectId: undefined })
    } else if (typeof params.id === 'string' && journalStore.get(params.id)) {
      setActiveId(params.id)
    } else if (typeof params.date === 'string') {
      setDayFilter(params.date)
      const first = entries.find((e) => e.date === params.date)
      if (first) setActiveId(first.id)
    } else if (!activeId) {
      const todays = entries.find((e) => e.date === today())
      if (todays) setActiveId(todays.id)
    }
  }, [loaded, params.new, params.id, params.date])

  const allTags = useMemo(() => [...new Set(entries.flatMap((e) => e.tags))].sort(), [entries])
  const marked = useMemo(() => new Set(entries.map((e) => e.date)), [entries])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries
      .filter(
        (e) =>
          (!q || e.title.toLowerCase().includes(q) || e.body.toLowerCase().includes(q)) &&
          (!tagFilter || e.tags.includes(tagFilter)) &&
          (!dayFilter || e.date === dayFilter),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)
  }, [entries, query, tagFilter, dayFilter])

  const hasToday = entries.some((e) => e.date === today())

  const deleteEntry = async (entry: JournalEntry) => {
    const ok = await dialogs.confirm('Delete this journal entry?', {
      message: `${formatDay(entry.date)}${entry.title ? `: ${entry.title}` : ''}`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    journalStore.remove(entry.id)
    if (activeId === entry.id) setActiveId(null)
  }

  const linkProject = async (entry: JournalEntry) => {
    const picked = await pickProject({ current: entry.projectId, allowNone: true })
    if (picked === undefined) return
    journalStore.update(entry.id, { projectId: picked })
    if (picked) logProjectActivity(picked, `Journal entry linked: ${entry.title || entry.date}`)
  }

  const createMemory = (entry: JournalEntry) => {
    const memory = memoryFromJournal(entry.id)
    if (memory) launchApp('memories', { id: memory.id })
  }

  const exportEntry = (entry: JournalEntry) =>
    void exportMarkdown('Journal', `${entry.date} ${entry.title}`.trim(), journalMarkdown(entry))

  const entryMenu = (entry: JournalEntry) =>
    contextMenuHandler(() => [
      { label: 'Open', icon: ExternalLink, action: () => setActiveId(entry.id) },
      { label: 'Create Memory', icon: BookHeart, action: () => createMemory(entry) },
      { label: 'Link to Project', icon: FolderKanban, action: () => void linkProject(entry) },
      { label: 'Export to Documents', icon: FileDown, action: () => exportEntry(entry) },
      separator,
      { label: 'Delete', icon: Trash2, danger: true, action: () => void deleteEntry(entry) },
    ])

  return (
    <div className="flex h-full">
      <ListPane
        narrowHidden={!!active}
        width="w-76"
        header={
          <>
            <div className="flex items-center gap-1.5">
              <SearchField value={query} onChange={setQuery} placeholder="Search journal" className="flex-1" />
              <button
                type="button"
                aria-label="New entry"
                title="New entry for today"
                onClick={() => createEntry(dayFilter ?? today())}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110"
              >
                <Plus size={16} />
              </button>
            </div>
            <JournalCalendar
              marked={marked}
              selected={dayFilter}
              onSelect={(d) => setDayFilter(dayFilter === d ? null : d)}
            />
            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {allTags.map((tag) => (
                  <Chip
                    key={tag}
                    active={tagFilter === tag}
                    onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                  >
                    #{tag}
                  </Chip>
                ))}
              </div>
            )}
            {dayFilter && (
              <div className="flex items-center justify-between rounded-lg bg-accent/10 px-2.5 py-1.5 text-[0.78rem]">
                <span>
                  {formatDay(dayFilter, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                <span className="flex gap-2">
                  <button type="button" className="text-accent hover:underline" onClick={() => createEntry(dayFilter)}>
                    Write
                  </button>
                  <button type="button" className="text-muted hover:text-fg" onClick={() => setDayFilter(null)}>
                    Show all
                  </button>
                </span>
              </div>
            )}
          </>
        }
        footer={`${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`}
      >
        {!hasToday && !dayFilter && !query && (
          <button
            type="button"
            onClick={() => createEntry()}
            className="mb-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-accent/50 px-2.5 py-2.5 text-left text-[0.84rem] text-accent hover:bg-accent/10"
          >
            <PenLine size={15} /> Write about today
          </button>
        )}
        {visible.length === 0 && (
          <div className="px-2 py-6 text-center text-[0.8rem] text-faint">
            {entries.length ? 'No matching entries' : 'No entries yet'}
          </div>
        )}
        {visible.map((entry) => (
          <ListItem
            key={entry.id}
            selected={entry.id === activeId}
            onClick={() => {
              setActiveId(entry.id)
              useWindows.getState().updateParams(windowId, { id: entry.id })
            }}
            onContextMenu={entryMenu(entry)}
            title={
              <span className="flex items-center gap-1.5">
                {moodEmoji(entry.mood) && <span className="text-[0.9rem]">{moodEmoji(entry.mood)}</span>}
                <span className="truncate">
                  {entry.title || formatDay(entry.date, { weekday: 'long', month: 'short', day: 'numeric' })}
                </span>
              </span>
            }
            meta={`${formatDay(entry.date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${entry.body.replace(/\s+/g, ' ').trim().slice(0, 60) || 'Empty'}`}
          />
        ))}
      </ListPane>

      {active ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="hidden shrink-0 border-b border-line px-3 py-1 @max-2xl/app:block">
            <MobileBack
              label="Journal"
              onClick={() => {
                setActiveId(null)
                useWindows.getState().updateParams(windowId, { id: undefined, date: undefined })
              }}
            />
          </div>
          <JournalEditor
            key={active.id}
            entry={active}
            onDelete={() => void deleteEntry(active)}
            onLink={() => void linkProject(active)}
            onMemory={() => createMemory(active)}
            onExport={() => exportEntry(active)}
          />
        </div>
      ) : (
        <div className="flex-1 @max-2xl/app:hidden">
          <EmptyState
            icon={<BookOpen size={30} />}
            title={entries.length ? 'Pick an entry, or start a new one' : 'Your journal is empty'}
            hint="A few lines about how the day went is enough. Entries save as you type."
            action={hasToday ? undefined : { label: "Write today's entry", onClick: () => createEntry() }}
          />
        </div>
      )}
    </div>
  )
}

type EditorProps = {
  entry: JournalEntry
  onDelete: () => void
  onLink: () => void
  onMemory: () => void
  onExport: () => void
}

function JournalEditor({ entry, onDelete, onLink, onMemory, onExport }: EditorProps) {
  const update = (change: Partial<JournalEntry>) => journalStore.update(entry.id, change)

  const attach = async () => {
    const paths = await pickFiles({ uploadDir: '/Documents/Journal/Attachments' })
    if (paths.length)
      update({ attachments: [...entry.attachments, ...paths.filter((p) => !entry.attachments.includes(p))] })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-line px-3 py-1.5">
        <input
          type="date"
          value={entry.date}
          onChange={(e) => e.target.value && update({ date: e.target.value })}
          aria-label="Date"
          className="h-7 rounded-md bg-transparent px-1.5 text-[0.82rem] text-muted outline-none hover:bg-hover focus:bg-input"
        />
        <span className="ml-1 text-[0.76rem] text-faint">{relativeDay(entry.date)}</span>
        <div className="flex-1" />
        <IconButton aria-label="Create memory" title="Save as a memory" onClick={onMemory}>
          <BookHeart size={15} />
        </IconButton>
        <IconButton aria-label="Link to project" title="Link to project" onClick={onLink}>
          <FolderKanban size={15} />
        </IconButton>
        <IconButton aria-label="Export" title="Export to Documents/Journal" onClick={onExport}>
          <FileDown size={15} />
        </IconButton>
        <IconButton aria-label="Delete entry" title="Delete entry" onClick={onDelete} className="hover:text-red-400">
          <Trash2 size={15} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6 @max-2xl/app:px-4">
        <div className="text-[0.8rem] font-medium tracking-wide text-accent uppercase">{formatDay(entry.date)}</div>
        <input
          value={entry.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder="Title (optional)"
          className="mt-1 w-full bg-transparent text-[1.4rem] font-semibold outline-none placeholder:text-faint"
        />
        <textarea
          autoFocus={!entry.body}
          value={entry.body}
          onChange={(e) => update({ body: e.target.value })}
          placeholder="How did today go?"
          spellCheck
          className="mt-3 min-h-56 w-full resize-none bg-transparent text-[0.95rem] leading-relaxed outline-none placeholder:text-faint"
          style={{ fieldSizing: 'content' } as CSSProperties}
        />

        <div className="mt-6 grid gap-5 border-t border-line pt-5">
          <Field label="Mood">
            <div className="flex gap-1.5">
              {MOODS.map((mood) => (
                <button
                  key={mood.value}
                  type="button"
                  title={mood.label}
                  aria-pressed={entry.mood === mood.value}
                  onClick={() => update({ mood: entry.mood === mood.value ? null : mood.value })}
                  className={cn(
                    'flex h-10 items-center gap-1.5 rounded-xl px-3 text-[0.82rem] transition',
                    entry.mood === mood.value
                      ? 'bg-accent/20 text-fg ring-1 ring-accent'
                      : 'bg-hover text-muted hover:text-fg',
                  )}
                >
                  <span className="text-[1.1rem]">{mood.emoji}</span>
                  {mood.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Tags">
            <TagInput tags={entry.tags} onChange={(tags) => update({ tags })} placeholder="#coding #family" />
          </Field>
          <Field label="Project">
            <div className="flex items-center gap-2">
              {entry.projectId ? (
                <RecordChip
                  refTo={{ kind: 'project', id: entry.projectId }}
                  onRemove={() => update({ projectId: null })}
                />
              ) : (
                <Button onClick={onLink}>
                  <FolderKanban size={14} /> Link to a project
                </Button>
              )}
            </div>
          </Field>
          <Field label="Attachments">
            <AttachmentStrip
              paths={entry.attachments}
              onAdd={() => void attach()}
              onRemove={(path) => update({ attachments: entry.attachments.filter((p) => p !== path) })}
            />
          </Field>
        </div>
        <div className="mt-6 text-[0.72rem] text-faint">
          Saved automatically · created {new Date(entry.created).toLocaleString()}
        </div>
      </div>
    </div>
  )
}
