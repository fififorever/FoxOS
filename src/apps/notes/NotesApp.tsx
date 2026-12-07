import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bold,
  Code,
  Eye,
  FileDown,
  FolderKanban,
  Heading,
  Italic,
  List,
  ListChecks,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Strikethrough,
  Trash2,
} from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { attempt } from '@/os/fs/actions'
import { basename, joinPath } from '@/os/fs/path'
import { fs } from '@/os/fs/service'
import { notify } from '@/os/notifications/store'
import { useNotes, type Note } from '@/os/notes/store'
import { logProjectActivity, pickProject } from '@/os/personal/services'
import { useRecords } from '@/os/personal/recordStore'
import { projectStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { renderMarkdown } from '@/lib/markdown'
import { EmptyState, IconButton } from '@/shell/ui/controls'
import { RecordChip } from '@/shell/ui/personal'
import { MobileBack } from '@/shell/ui/MobileTabs'

type Format = { label: string; icon: typeof Bold; wrap?: [string, string]; prefix?: string }

const FORMATS: Format[] = [
  { label: 'Bold (Ctrl+B)', icon: Bold, wrap: ['**', '**'] },
  { label: 'Italic (Ctrl+I)', icon: Italic, wrap: ['*', '*'] },
  { label: 'Strikethrough', icon: Strikethrough, wrap: ['~~', '~~'] },
  { label: 'Inline code', icon: Code, wrap: ['`', '`'] },
  { label: 'Heading', icon: Heading, prefix: '## ' },
  { label: 'Bullet list', icon: List, prefix: '- ' },
  { label: 'Checklist', icon: ListChecks, prefix: '- [ ] ' },
]

function relative(time: number) {
  const diff = Date.now() - time
  if (diff < 60_000) return 'Just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`
  if (new Date(time).toDateString() === new Date().toDateString())
    return new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  return new Date(time).toLocaleDateString()
}

export function NotesApp({ windowId, params }: AppProps) {
  const notes = useNotes((s) => s.notes)
  // Loaded so a linked project can be shown under the title.
  useRecords(projectStore)
  const { create, update, remove } = useNotes.getState()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState(false)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [focusTitle, setFocusTitle] = useState(false)

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    return notes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.modified - a.modified)
  }, [notes, query])

  const active = notes.find((n) => n.id === activeId) ?? null
  useWindowTitle(active ? `${active.title} · Notes` : 'Notes')

  // Select a note on launch (from search), or the most recent one.
  useEffect(() => {
    if (typeof params.noteId === 'string' && notes.some((n) => n.id === params.noteId)) setActiveId(params.noteId)
  }, [params.noteId])

  // "Open with Notes" on a text file imports it as a new note.
  useEffect(() => {
    if (typeof params.path !== 'string' || !fs.exists(params.path)) return
    const note = create({ title: basename(params.path).replace(/\.[^.]+$/, ''), content: fs.readSync(params.path) })
    setActiveId(note.id)
    notify({ title: 'Notes', message: `Imported "${basename(params.path)}" as a note.`, icon: 'notes', duration: 3000 })
    // Consume the parameter so a restored session doesn't import the file again.
    useWindows.getState().updateParams(windowId, { path: undefined })
  }, [params.path])

  const newNote = () => {
    const note = create()
    setActiveId(note.id)
    useWindows.getState().updateParams(windowId, { noteId: note.id })
    setPreview(false)
    setQuery('')
    setFocusTitle(true)
  }

  // After creating a note, put the cursor in its title with the placeholder text selected.
  useEffect(() => {
    if (!focusTitle) return
    setFocusTitle(false)
    titleRef.current?.focus()
    titleRef.current?.select()
  }, [focusTitle])

  const deleteNote = async (note: Note) => {
    const ok = await dialogs.confirm(`Delete "${note.title}"?`, {
      message: 'This note will be permanently deleted.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    const index = sorted.findIndex((n) => n.id === note.id)
    remove(note.id)
    if (activeId === note.id) setActiveId(sorted[index + 1]?.id ?? sorted[index - 1]?.id ?? null)
  }

  const renameNote = async (note: Note) => {
    const title = await dialogs.prompt('Rename note', { defaultValue: note.title, confirmLabel: 'Rename' })
    if (title?.trim()) update(note.id, { title: title.trim() })
  }

  const exportNote = async (note: Note) => {
    const name = fs.uniqueName('/Documents', `${note.title.replace(/[/\\]/g, '-') || 'Note'}.md`)
    const path = joinPath('/Documents', name)
    const ok = await attempt(async () => {
      await fs.write(path, note.content)
      return true
    })
    if (ok) notify({ title: 'Note exported', message: `Saved to Documents/${name}`, icon: 'notes', tone: 'success' })
  }

  const applyFormat = (format: Format) => {
    const el = editorRef.current
    if (!el || !active) return
    const { selectionStart: start, selectionEnd: end, value } = el
    let next: string
    let cursor: [number, number]
    if (format.wrap) {
      const [before, after] = format.wrap
      next = value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end)
      cursor = [start + before.length, end + before.length]
    } else {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1
      next = value.slice(0, lineStart) + format.prefix + value.slice(lineStart)
      cursor = [start + format.prefix!.length, end + format.prefix!.length]
    }
    update(active.id, { content: next })
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(...cursor)
    })
  }

  const linkProject = async (note: Note) => {
    const projectId = await pickProject({ current: note.projectId, allowNone: true })
    if (projectId === undefined) return
    update(note.id, { projectId })
    if (projectId) logProjectActivity(projectId, `Note linked: ${note.title}`)
  }

  const noteMenu = (note: Note) =>
    contextMenuHandler(() => [
      { label: 'Rename', icon: Pencil, action: () => void renameNote(note) },
      {
        label: note.pinned ? 'Unpin' : 'Pin to top',
        icon: note.pinned ? PinOff : Pin,
        action: () => update(note.id, { pinned: !note.pinned }),
      },
      { label: 'Export to Documents', icon: FileDown, action: () => void exportNote(note) },
      { label: 'Link to project', icon: FolderKanban, action: () => void linkProject(note) },
      separator,
      { label: 'Delete', icon: Trash2, danger: true, action: () => void deleteNote(note) },
    ])

  return (
    <div className="flex h-full">
      <aside
        className={cn(
          'flex w-60 shrink-0 flex-col border-r border-line bg-sidebar @max-2xl/app:w-full @max-2xl/app:border-r-0',
          active && '@max-2xl/app:hidden',
        )}
      >
        <div className="flex items-center gap-1.5 p-2">
          <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-input px-2 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
            <Search size={14} className="text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes"
              className="min-w-0 flex-1 bg-transparent text-[0.82rem] outline-none placeholder:text-faint"
            />
          </label>
          <button
            type="button"
            aria-label="New note"
            title="New note"
            onClick={newNote}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110"
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {sorted.length === 0 && (
            <div className="px-2 py-6 text-center text-[0.8rem] text-faint">
              {query ? 'No matching notes' : 'No notes yet'}
            </div>
          )}
          {sorted.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => {
                setActiveId(note.id)
                useWindows.getState().updateParams(windowId, { noteId: note.id })
              }}
              onContextMenu={noteMenu(note)}
              className={cn(
                'block w-full rounded-lg px-2.5 py-2 text-left transition',
                note.id === activeId ? 'bg-accent/15' : 'hover:bg-hover',
              )}
            >
              <span className="flex items-center gap-1.5">
                {note.pinned && <Pin size={11} className="shrink-0 text-accent" />}
                <span className="truncate text-[0.84rem] font-medium">{note.title || 'Untitled note'}</span>
              </span>
              <span className="mt-0.5 flex gap-2 text-[0.74rem] text-faint">
                <span className="shrink-0">{relative(note.modified)}</span>
                <span className="truncate">
                  {note.content
                    .replace(/[#*`>~\-[\]]/g, '')
                    .replace(/\s+/g, ' ')
                    .trim() || 'Empty'}
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="border-t border-line px-3 py-1.5 text-[0.72rem] text-faint">
          {notes.length} note{notes.length === 1 ? '' : 's'}
        </div>
      </aside>

      {active ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-line px-2 py-1.5">
            <MobileBack
              label="Notes"
              onClick={() => {
                setActiveId(null)
                useWindows.getState().updateParams(windowId, { noteId: undefined })
              }}
            />
            {FORMATS.map((format) => (
              <IconButton
                key={format.label}
                aria-label={format.label}
                title={format.label}
                disabled={preview}
                onClick={() => applyFormat(format)}
              >
                <format.icon size={15} />
              </IconButton>
            ))}
            <div className="flex-1" />
            <IconButton
              aria-label={preview ? 'Edit' : 'Preview'}
              title={preview ? 'Edit' : 'Preview'}
              active={preview}
              onClick={() => setPreview(!preview)}
            >
              {preview ? <Pencil size={15} /> : <Eye size={15} />}
            </IconButton>
            <IconButton
              aria-label={active.pinned ? 'Unpin' : 'Pin'}
              title={active.pinned ? 'Unpin' : 'Pin to top'}
              active={active.pinned}
              onClick={() => update(active.id, { pinned: !active.pinned })}
            >
              <Pin size={15} />
            </IconButton>
            <IconButton
              aria-label="Link to project"
              title="Link to project"
              active={!!active.projectId}
              onClick={() => void linkProject(active)}
            >
              <FolderKanban size={15} />
            </IconButton>
            <IconButton
              aria-label="Export to Documents"
              title="Export to Documents"
              onClick={() => void exportNote(active)}
            >
              <FileDown size={15} />
            </IconButton>
            <IconButton
              aria-label="Delete note"
              title="Delete note"
              onClick={() => void deleteNote(active)}
              className="hover:text-red-400"
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
          <div className="flex min-h-0 flex-1 flex-col px-8 pt-5 @max-2xl/app:px-4">
            <input
              ref={titleRef}
              onKeyDown={(e) => e.key === 'Enter' && editorRef.current?.focus()}
              value={active.title}
              onChange={(e) => update(active.id, { title: e.target.value })}
              placeholder="Title"
              className="bg-transparent text-[1.45rem] font-semibold outline-none placeholder:text-faint"
            />
            <div className="mt-1 mb-3 text-[0.74rem] text-faint">
              Edited {relative(active.modified)} · saved automatically
              {active.projectId && projectStore.get(active.projectId) && (
                <span className="ml-2 inline-flex align-middle">
                  <RecordChip
                    refTo={{ kind: 'project', id: active.projectId }}
                    onRemove={() => update(active.id, { projectId: null })}
                  />
                </span>
              )}
            </div>
            {preview ? (
              <div
                className="fx-prose selectable min-h-0 flex-1 overflow-y-auto pb-6 text-[0.92rem] leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(active.content) }}
              />
            ) : (
              <textarea
                ref={editorRef}
                value={active.content}
                onChange={(e) => update(active.id, { content: e.target.value })}
                onKeyDown={(e) => {
                  if (!(e.ctrlKey || e.metaKey)) return
                  const format = e.key === 'b' ? FORMATS[0] : e.key === 'i' ? FORMATS[1] : null
                  if (format) {
                    e.preventDefault()
                    applyFormat(format)
                  }
                }}
                placeholder="Start writing… Markdown formatting is supported."
                spellCheck
                className="min-h-0 flex-1 resize-none bg-transparent pb-6 text-[0.92rem] leading-relaxed outline-none placeholder:text-faint"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 @max-2xl/app:hidden">
          <EmptyState
            icon={<StickyNote size={30} />}
            title="No note selected"
            hint="Create a note with the + button. Notes are saved as you type."
          />
        </div>
      )}
    </div>
  )
}
