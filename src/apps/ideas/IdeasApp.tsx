import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Archive, ArchiveRestore, ExternalLink, FolderKanban, Lightbulb, Link2, Plus, Tag, Trash2 } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { launchApp } from '@/os/launch'
import { ideaTitle } from '@/os/personal/links'
import { IDEA_STATUSES, type Idea, type IdeaStatus } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { ideaToProject, logProjectActivity, markIdeaVisited, pickProject } from '@/os/personal/services'
import { ideaStore, projectStore } from '@/os/personal/stores'
import { matchesQuery } from '@/os/search/service'
import { contextMenuHandler, separator, type MenuItem } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { relativeDay, toDateString } from '@/lib/dates'
import { Button, EmptyState, IconButton, Select } from '@/shell/ui/controls'
import { Chip, Field, RecordChip, SearchField, TagInput, TextArea, normalizeTag } from '@/shell/ui/personal'
import { IDEA_STATUS_COLORS, IDEA_STATUS_LABELS } from './labels'
import { MobileBack } from '@/shell/ui/MobileTabs'

type Filter = IdeaStatus | 'all'

export function StatusPill({ status }: { status: IdeaStatus }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-[0.68rem] font-medium', IDEA_STATUS_COLORS[status])}>
      {IDEA_STATUS_LABELS[status]}
    </span>
  )
}

export function IdeasApp({ windowId, params }: AppProps) {
  const ideas = useRecords(ideaStore)
  useRecords(projectStore)
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [showArchived, setShowArchived] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const captureRef = useRef<HTMLTextAreaElement>(null)

  const selected = ideas.find((i) => i.id === selectedId) ?? null
  useWindowTitle(selected ? `${ideaTitle(selected)} · Ideas` : 'Ideas')

  // Open a specific idea when launched with {id}; consume the param.
  useEffect(() => {
    if (typeof params.id !== 'string') return
    void ideaStore.load().then(() => {
      if (ideaStore.get(params.id as string)) select(params.id as string)
      useWindows.getState().updateParams(windowId, { id: undefined })
    })
  }, [params.id])

  const select = (id: string) => {
    setSelectedId(id)
    const idea = ideaStore.get(id)
    if (idea) markIdeaVisited(idea)
  }

  const visible = useMemo(
    () =>
      ideas
        .filter((i) => (showArchived ? i.archived : !i.archived))
        .filter((i) => filter === 'all' || i.status === filter)
        .filter((i) => !query.trim() || matchesQuery(query, i.title, i.body, ...i.tags))
        .sort((a, b) => b.created - a.created),
    [ideas, filter, showArchived, query],
  )

  const inboxCount = ideas.filter((i) => !i.archived && i.status === 'inbox').length

  const capture = () => {
    const body = draft.trim()
    if (!body) return
    ideaStore.create({ body })
    setDraft('')
  }

  const convert = (idea: Idea) => {
    const project = ideaToProject(idea.id)
    if (project) launchApp('projects', { id: project.id })
  }

  const remove = async (idea: Idea) => {
    const ok = await dialogs.confirm(`Delete "${ideaTitle(idea)}"?`, {
      message: 'This idea will be permanently deleted.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    ideaStore.remove(idea.id)
    if (selectedId === idea.id) setSelectedId(null)
  }

  const addTag = async (idea: Idea) => {
    const tag = await dialogs.prompt('Add tag', { confirmLabel: 'Add' })
    const clean = tag ? normalizeTag(tag) : ''
    if (clean && !idea.tags.includes(clean)) ideaStore.update(idea.id, { tags: [...idea.tags, clean] })
  }

  const linkProject = async (idea: Idea) => {
    const projectId = await pickProject({ current: idea.projectId, allowNone: true })
    if (projectId === undefined) return
    ideaStore.update(idea.id, { projectId })
    if (projectId) logProjectActivity(projectId, `Idea linked: ${ideaTitle(idea)}`)
  }

  const menu = (idea: Idea): MenuItem[] => [
    { label: 'Open', icon: ExternalLink, action: () => select(idea.id) },
    { label: idea.projectId ? 'Open project' : 'Convert to project', icon: FolderKanban, action: () => convert(idea) },
    { label: 'Link to project', icon: Link2, action: () => void linkProject(idea) },
    { label: 'Add tag', icon: Tag, action: () => void addTag(idea) },
    separator,
    {
      label: idea.archived ? 'Unarchive' : 'Archive',
      icon: idea.archived ? ArchiveRestore : Archive,
      action: () => ideaStore.update(idea.id, { archived: !idea.archived }),
    },
    { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(idea) },
  ]

  return (
    <div className="flex h-full">
      <div className={cn('flex min-w-0 flex-1 flex-col', selected && '@max-2xl/app:hidden')}>
        {/* Quick capture: the whole point of the app. */}
        <div className="border-b border-line p-3">
          <div className="rounded-xl bg-input p-2 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
            <textarea
              ref={captureRef}
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  capture()
                }
              }}
              rows={2}
              placeholder="What if..."
              className="w-full resize-none bg-transparent px-1 text-[0.95rem] leading-relaxed outline-none placeholder:text-faint"
            />
            <div className="flex items-center justify-between px-1">
              <span className="text-[0.72rem] text-faint">
                Enter to save, Shift+Enter for a new line. Sort it out later.
              </span>
              <Button variant="primary" disabled={!draft.trim()} onClick={capture}>
                <Plus size={14} /> New idea
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
            All
          </Chip>
          {IDEA_STATUSES.map((s) => (
            <Chip key={s} active={filter === s} onClick={() => setFilter(s)}>
              {IDEA_STATUS_LABELS[s]}
            </Chip>
          ))}
          <Chip active={showArchived} onClick={() => setShowArchived(!showArchived)}>
            <span className="flex items-center gap-1">
              <Archive size={11} /> Archived
            </span>
          </Chip>
          <SearchField value={query} onChange={setQuery} placeholder="Search ideas" className="ml-auto w-48" />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {visible.length === 0 ? (
            ideas.length === 0 ? (
              <EmptyState
                icon={<Lightbulb size={30} />}
                title="No ideas yet"
                hint="Type anything above. Half-formed thoughts are welcome here."
                action={{ label: 'New idea', onClick: () => captureRef.current?.focus() }}
              />
            ) : (
              <EmptyState icon={<Lightbulb size={28} />} title="Nothing here" hint="No ideas match this filter." />
            )
          ) : (
            visible.map((idea) => (
              <button
                key={idea.id}
                type="button"
                onClick={() => select(idea.id)}
                onContextMenu={contextMenuHandler(() => menu(idea))}
                className={cn(
                  'mb-1 block w-full rounded-xl px-3 py-2.5 text-left transition',
                  idea.id === selectedId ? 'bg-accent/15' : 'hover:bg-hover',
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[0.88rem] font-medium">{ideaTitle(idea)}</span>
                  <StatusPill status={idea.status} />
                </span>
                {idea.title.trim() && idea.body.trim() && (
                  <span className="mt-0.5 line-clamp-2 block text-[0.78rem] text-muted">{idea.body}</span>
                )}
                <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.72rem] text-faint">
                  <span>{relativeDay(toDateString(idea.created))}</span>
                  {idea.tags.map((t) => (
                    <span key={t}>#{t}</span>
                  ))}
                  {idea.projectId && projectStore.get(idea.projectId) && (
                    <span className="flex items-center gap-1 text-accent">
                      <FolderKanban size={11} /> {projectStore.get(idea.projectId)!.name}
                    </span>
                  )}
                </span>
              </button>
            ))
          )}
        </div>
        <div className="border-t border-line px-3 py-1.5 text-[0.72rem] text-faint">
          {ideas.filter((i) => !i.archived).length} ideas · {inboxCount} in inbox
        </div>
      </div>

      {selected && (
        <div className="flex w-[340px] shrink-0 flex-col @max-2xl/app:w-full">
          <div className="hidden shrink-0 border-b border-line px-3 py-1 @max-2xl/app:block">
            <MobileBack label="Ideas" onClick={() => setSelectedId(null)} />
          </div>
          <IdeaDetail
            idea={selected}
            onConvert={() => convert(selected)}
            onLink={() => void linkProject(selected)}
            onMenu={contextMenuHandler(() => menu(selected))}
          />
        </div>
      )}
    </div>
  )
}

function IdeaDetail({
  idea,
  onConvert,
  onLink,
  onMenu,
}: {
  idea: Idea
  onConvert: () => void
  onLink: () => void
  onMenu: (e: ReactMouseEvent) => void
}) {
  const update = (change: Partial<Idea>) => ideaStore.update(idea.id, change)
  return (
    <aside className="flex min-h-0 flex-1 flex-col border-l border-line bg-sidebar @max-2xl/app:border-l-0">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="text-[0.72rem] text-faint">
          Captured {relativeDay(toDateString(idea.created))} · revisited {idea.revisits} time
          {idea.revisits === 1 ? '' : 's'}
        </span>
        <IconButton aria-label="More" title="More actions" onClick={onMenu} onContextMenu={onMenu}>
          <span className="text-lg leading-none">⋯</span>
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <input
          value={idea.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder={ideaTitle(idea)}
          aria-label="Title"
          className="w-full bg-transparent text-[1.1rem] font-semibold outline-none placeholder:text-faint"
        />
        <TextArea
          value={idea.body}
          onChange={(e) => update({ body: e.target.value })}
          rows={8}
          placeholder="Describe the idea"
        />
        <Field label="Status">
          <Select value={idea.status} onChange={(e) => update({ status: e.target.value as IdeaStatus })}>
            {IDEA_STATUSES.map((s) => (
              <option key={s} value={s}>
                {IDEA_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tags">
          <TagInput tags={idea.tags} onChange={(tags) => update({ tags })} />
        </Field>
        <Field label="Project">
          <div className="flex flex-wrap items-center gap-2">
            {idea.projectId && projectStore.get(idea.projectId) ? (
              <RecordChip
                refTo={{ kind: 'project', id: idea.projectId }}
                onRemove={() => update({ projectId: null })}
              />
            ) : (
              <span className="text-[0.8rem] text-faint">Not linked</span>
            )}
            <Button onClick={onLink}>
              <Link2 size={13} /> Link
            </Button>
          </div>
        </Field>
        {idea.archived && (
          <div className="rounded-lg bg-hover px-3 py-2 text-[0.78rem] text-muted">This idea is archived.</div>
        )}
      </div>
      <div className="border-t border-line p-3">
        <Button variant="primary" className="w-full" onClick={onConvert}>
          <FolderKanban size={14} /> {idea.projectId ? 'Open project' : 'Convert to project'}
        </Button>
      </div>
    </aside>
  )
}
