import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, Eye, FileDown, Pencil, ScrollText, Trash2 } from 'lucide-react'
import { DEV_NOTE_CATEGORIES, type DevNoteCategory, type DeveloperNote } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { exportMarkdown, logProjectActivity } from '@/os/personal/services'
import { devNoteStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { toDateString } from '@/lib/dates'
import { formatDate } from '@/lib/format'
import { renderMarkdown } from '@/lib/markdown'
import { EmptyState, IconButton, TextInput } from '@/shell/ui/controls'
import { Field, ListItem, ListPane, SearchField, TagInput, TextArea } from '@/shell/ui/personal'
import { AddButton, CategoryPill, ProjectLink } from './shared'

type Kind = DeveloperNote['kind']

const COPY: Record<Kind, { noun: string; emptyTitle: string; emptyHint: string; folder: string }> = {
  architecture: {
    noun: 'document',
    emptyTitle: 'No architecture documents',
    emptyHint: 'Describe how a system fits together: components, data flow, decisions. Markdown is supported.',
    folder: 'Developer/Architecture',
  },
  journal: {
    noun: 'entry',
    emptyTitle: 'Developer journal is empty',
    emptyHint: 'Record bugs, fixes, discoveries and the reasoning behind decisions.',
    folder: 'Developer/Journal',
  },
}

function noteMarkdown(note: DeveloperNote) {
  const meta = [
    note.kind === 'journal' && note.category ? `Category: ${note.category}` : '',
    note.tags.length ? `Tags: ${note.tags.map((t) => `#${t}`).join(' ')}` : '',
    `Written: ${formatDate(note.created)}`,
  ].filter(Boolean)
  return `# ${note.title || 'Untitled'}\n\n${meta.join('\n')}\n\n${note.body}\n`
}

export function NotesSection({ kind, focusId }: { kind: Kind; focusId?: string }) {
  const all = useRecords(devNoteStore)
  const notes = useMemo(() => all.filter((n) => n.kind === kind), [all, kind])
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<DevNoteCategory | null>(null)
  const [preview, setPreview] = useState(kind === 'architecture')
  const copy = COPY[kind]

  useEffect(() => {
    if (focusId) setSelectedId(focusId)
  }, [focusId])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return notes
      .filter((n) => !category || n.category === category)
      .filter((n) => !q || [n.title, n.body, ...n.tags].join('\n').toLowerCase().includes(q))
      .sort((a, b) => (kind === 'journal' ? b.created - a.created : b.modified - a.modified))
  }, [notes, query, category, kind])

  const selected = notes.find((n) => n.id === selectedId) ?? null

  const create = () => {
    const note = devNoteStore.create({
      kind,
      category: kind === 'journal' ? (category ?? 'discovery') : null,
      title: '',
    })
    setSelectedId(note.id)
    setPreview(false)
  }

  const remove = async (note: DeveloperNote) => {
    if (!(await dialogs.confirm(`Delete "${note.title || 'Untitled'}"?`, { confirmLabel: 'Delete', danger: true })))
      return
    devNoteStore.remove(note.id)
    if (selectedId === note.id) setSelectedId(null)
  }

  const exportNote = (note: DeveloperNote) =>
    void exportMarkdown(copy.folder, note.title || toDateString(note.created), noteMarkdown(note))

  const menu = (note: DeveloperNote) =>
    contextMenuHandler(() => [
      { label: 'Open', icon: ExternalLink, action: () => setSelectedId(note.id) },
      { label: 'Export to Documents', icon: FileDown, action: () => exportNote(note) },
      separator,
      { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(note) },
    ])

  // Journal entries are grouped by day to read like a timeline.
  let lastDay = ''

  return (
    <div className="flex h-full min-w-0 flex-1">
      <ListPane
        header={
          <>
            <div className="flex gap-1.5">
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={kind === 'journal' ? 'Search journal' : 'Search documents'}
                className="flex-1"
              />
              <AddButton label={`New ${copy.noun}`} onClick={create} />
            </div>
            {kind === 'journal' && (
              <div className="flex flex-wrap gap-1">
                {DEV_NOTE_CATEGORIES.map((c) => (
                  <CategoryPill
                    key={c}
                    category={c}
                    active={category === null || category === c}
                    onClick={() => setCategory(category === c ? null : c)}
                  />
                ))}
              </div>
            )}
          </>
        }
        footer={`${notes.length} ${copy.noun}${notes.length === 1 ? '' : 's'}`}
      >
        {visible.length === 0 && (
          <div className="px-2 py-6 text-center text-[0.8rem] text-faint">
            {notes.length ? 'Nothing matches' : `No ${copy.noun}s yet`}
          </div>
        )}
        {visible.map((note) => {
          const day = toDateString(note.created)
          const header = kind === 'journal' && day !== lastDay ? day : null
          lastDay = day
          return (
            <div key={note.id}>
              {header && (
                <div className="px-2.5 pt-2 pb-1 text-[0.7rem] font-semibold tracking-wide text-faint uppercase">
                  {new Date(note.created).toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
              )}
              <ListItem
                selected={note.id === selectedId}
                onClick={() => setSelectedId(note.id)}
                onContextMenu={menu(note)}
                title={note.title || 'Untitled'}
                meta={
                  note.body
                    .replace(/[#*`>]/g, '')
                    .replace(/\s+/g, ' ')
                    .slice(0, 80) || 'Empty'
                }
              >
                {kind === 'journal' && note.category && (
                  <span className="mt-1.5 block">
                    <CategoryPill category={note.category} />
                  </span>
                )}
              </ListItem>
            </div>
          )
        })}
      </ListPane>

      {selected ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-1 border-b border-line px-3 py-1.5">
            {kind === 'journal' && (
              <div className="mr-2 flex gap-1">
                {DEV_NOTE_CATEGORIES.map((c) => (
                  <CategoryPill
                    key={c}
                    category={c}
                    active={selected.category === c}
                    onClick={() => devNoteStore.update(selected.id, { category: c })}
                  />
                ))}
              </div>
            )}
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
              aria-label="Export to Documents"
              title="Export to Documents"
              onClick={() => exportNote(selected)}
            >
              <FileDown size={15} />
            </IconButton>
            <IconButton aria-label="Delete" title="Delete" onClick={() => void remove(selected)}>
              <Trash2 size={15} />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
            <TextInput
              value={selected.title}
              onChange={(e) => devNoteStore.update(selected.id, { title: e.target.value })}
              onBlur={() => {
                // Log once the entry has a title, so the project feed reads well.
                if (kind === 'journal' && selected.projectId && selected.title && !loggedOnce.has(selected.id)) {
                  loggedOnce.add(selected.id)
                  logProjectActivity(selected.projectId, `Dev journal: ${selected.title}`)
                }
              }}
              placeholder={kind === 'journal' ? 'What happened?' : 'Document title'}
              className="h-10 text-[1.05rem] font-semibold"
            />
            {preview ? (
              <div
                className="fx-prose selectable min-h-40 text-[0.9rem] leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(selected.body || '*Nothing written yet.*') }}
              />
            ) : (
              <TextArea
                rows={kind === 'architecture' ? 18 : 12}
                value={selected.body}
                onChange={(e) => devNoteStore.update(selected.id, { body: e.target.value })}
                placeholder={
                  kind === 'journal'
                    ? 'Symptoms, cause, fix, and what you learned. Markdown works.'
                    : '## Overview\n\n## Components\n\n## Data flow\n\n## Decisions'
                }
                className="font-mono text-[0.84rem]"
              />
            )}
            <Field label="Tags">
              <TagInput tags={selected.tags} onChange={(tags) => devNoteStore.update(selected.id, { tags })} />
            </Field>
            <Field label="Project">
              <ProjectLink
                projectId={selected.projectId}
                onChange={(projectId) => {
                  devNoteStore.update(selected.id, { projectId })
                  if (projectId) {
                    loggedOnce.add(selected.id)
                    logProjectActivity(
                      projectId,
                      `${kind === 'journal' ? 'Dev journal' : 'Architecture doc'}: ${selected.title || 'Untitled'}`,
                    )
                  }
                }}
              />
            </Field>
          </div>
        </div>
      ) : (
        <div className="flex-1">
          <EmptyState
            icon={<ScrollText size={30} />}
            title={copy.emptyTitle}
            hint={copy.emptyHint}
            action={{ label: `New ${copy.noun}`, onClick: create }}
          />
        </div>
      )}
    </div>
  )
}

/** Entries already announced in their project's activity feed during this session. */
const loggedOnce = new Set<string>()
