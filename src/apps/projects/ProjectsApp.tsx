import { useEffect, useMemo, useState } from 'react'
import { FolderKanban, Plus, Skull } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { useNotes } from '@/os/notes/store'
import { PROJECT_STATUSES, type ProjectStatus } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { loadPersonalData, PROJECT_STATUS_LABELS, projectLastActivity } from '@/os/personal/services'
import { projectStore } from '@/os/personal/stores'
import { matchesQuery } from '@/os/search/service'
import { contextMenuHandler } from '@/os/ui/contextMenu'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { relativeDay, toDateString } from '@/lib/dates'
import { cn } from '@/lib/format'
import { Button, EmptyState, Select } from '@/shell/ui/controls'
import { ListPane, SearchField } from '@/shell/ui/personal'
import { Graveyard } from './Graveyard'
import { ProjectWorkspace } from './ProjectWorkspace'
import { ProjectStatusPill, projectMenu } from './shared'
import { MobileBack } from '@/shell/ui/MobileTabs'

type View = { kind: 'project'; id: string } | { kind: 'graveyard' } | { kind: 'none' }
type Filter = ProjectStatus | 'open' | 'all'

export function ProjectsApp({ windowId, params }: AppProps) {
  const projects = useRecords(projectStore)
  // Relations and last-activity need every personal store, plus notes.
  useNotes((s) => s.notes)
  const [ready, setReady] = useState(false)
  const [view, setView] = useState<View>({ kind: 'none' })
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('open')

  useEffect(() => void loadPersonalData().then(() => setReady(true)), [])

  useEffect(() => {
    if (typeof params.id === 'string') setView({ kind: 'project', id: params.id })
    else if (params.view === 'graveyard') setView({ kind: 'graveyard' })
    else return
    useWindows.getState().updateParams(windowId, { id: undefined, view: undefined })
  }, [params.id, params.view, windowId])

  const current = view.kind === 'project' ? projects.find((p) => p.id === view.id) : undefined
  useWindowTitle(current ? `${current.name} · Projects` : view.kind === 'graveyard' ? 'Abandoned Projects' : 'Projects')

  const visible = useMemo(
    () =>
      projects
        .filter((p) => p.status !== 'abandoned')
        .filter((p) =>
          filter === 'all'
            ? true
            : filter === 'open'
              ? p.status !== 'archived' && p.status !== 'completed'
              : p.status === filter,
        )
        .filter((p) => !query.trim() || matchesQuery(query, p.name, p.description, ...p.tags))
        .map((p) => ({ project: p, last: ready ? projectLastActivity(p) : p.modified }))
        .sort((a, b) => b.last - a.last),
    [projects, filter, query, ready],
  )
  const buried = projects.filter((p) => p.status === 'abandoned').length

  const create = () => {
    const project = projectStore.create({
      name: 'New project',
      status: 'planning',
      activity: [{ at: Date.now(), text: 'Project created' }],
    })
    setView({ kind: 'project', id: project.id })
  }

  return (
    <div className="flex h-full">
      <ListPane
        narrowHidden={view.kind !== 'none'}
        header={
          <>
            <Button variant="primary" className="w-full" onClick={create}>
              <Plus size={14} /> New project
            </Button>
            <SearchField value={query} onChange={setQuery} placeholder="Search projects" />
            <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="w-full">
              <option value="open">In progress (not completed or archived)</option>
              <option value="all">All active and archived projects</option>
              {PROJECT_STATUSES.filter((s) => s !== 'abandoned').map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </>
        }
        footer={`${projects.length} project${projects.length === 1 ? '' : 's'}`}
      >
        {visible.length === 0 && (
          <div className="px-2 py-6 text-center text-[0.8rem] text-faint">
            {projects.length ? 'No projects match.' : 'No projects yet.'}
          </div>
        )}
        {visible.map(({ project, last }) => (
          <button
            key={project.id}
            type="button"
            onClick={() => setView({ kind: 'project', id: project.id })}
            onContextMenu={contextMenuHandler(() =>
              projectMenu(
                project,
                () => setView({ kind: 'project', id: project.id }),
                () => setView({ kind: 'none' }),
              ),
            )}
            className={cn(
              'mb-0.5 block w-full rounded-lg px-2.5 py-2 text-left transition',
              current?.id === project.id ? 'bg-accent/15' : 'hover:bg-hover',
            )}
          >
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[0.86rem] font-medium">{project.name}</span>
              <ProjectStatusPill status={project.status} />
            </span>
            <span className="mt-0.5 block text-[0.72rem] text-faint">
              Last activity {relativeDay(toDateString(last))}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setView({ kind: 'graveyard' })}
          className={cn(
            'mt-3 flex w-full items-center gap-2.5 rounded-lg border border-line px-2.5 py-2 text-left text-[0.84rem] transition',
            view.kind === 'graveyard' ? 'bg-stone-500/20 text-fg' : 'text-muted hover:bg-hover hover:text-fg',
          )}
        >
          <Skull size={15} />
          <span className="flex-1">Abandoned Projects</span>
          <span className="text-[0.72rem] text-faint">{buried}</span>
        </button>
      </ListPane>

      <div className={cn('flex min-w-0 flex-1 flex-col', view.kind === 'none' && '@max-2xl/app:hidden')}>
        <div className="hidden shrink-0 border-b border-line px-3 py-1 @max-2xl/app:block">
          <MobileBack label="Projects" onClick={() => setView({ kind: 'none' })} />
        </div>
        <div className="min-h-0 flex-1">
          {view.kind === 'graveyard' ? (
            <Graveyard
              projects={projects.filter((p) => p.status === 'abandoned')}
              onOpen={(id) => setView({ kind: 'project', id })}
            />
          ) : current ? (
            <ProjectWorkspace
              key={current.id}
              project={current}
              ready={ready}
              onDeleted={() => setView({ kind: 'none' })}
            />
          ) : (
            <EmptyState
              icon={<FolderKanban size={30} />}
              title={projects.length ? 'Pick a project' : 'No projects yet'}
              hint="Projects are the things you are actually building or doing. Ideas can grow into them."
              action={{ label: 'New project', onClick: create }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
