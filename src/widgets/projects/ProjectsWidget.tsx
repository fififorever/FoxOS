import { FolderKanban } from 'lucide-react'
import { launchApp } from '@/os/launch'
import type { ProjectStatus } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { projectStore } from '@/os/personal/stores'
import type { WidgetProps } from '../types'
import { WidgetHeader, WidgetMessage } from '../ui'
import type { ProjectsOptions } from '.'

const INCLUDE: Record<ProjectsOptions['include'], ProjectStatus[]> = {
  active: ['active'],
  planning: ['planning', 'idea'],
  open: ['idea', 'planning', 'active', 'paused'],
}

export function ProjectsWidget({ options }: WidgetProps<ProjectsOptions>) {
  const projects = useRecords(projectStore)
    .filter((p) => INCLUDE[options.include].includes(p.status))
    .sort((a, b) => b.modified - a.modified)

  if (!projects.length) {
    return (
      <WidgetMessage
        icon={<FolderKanban size={22} />}
        title="No projects here"
        action={{ label: 'Open Projects', onClick: () => launchApp('projects') }}
      />
    )
  }
  return (
    <div className="flex h-full flex-col p-3">
      <WidgetHeader icon={<FolderKanban size={14} />} title="Projects" right={String(projects.length)} />
      <ul className="min-h-0 flex-1 space-y-1 overflow-auto">
        {projects.map((p) => {
          const done = p.tasks.filter((t) => t.done).length
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => launchApp('projects', { id: p.id })}
                className="block w-full rounded-lg px-1.5 py-1 text-left hover:bg-hover"
              >
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[0.82rem] font-medium">{p.name}</span>
                  {p.tasks.length > 0 && (
                    <span className="shrink-0 text-[0.7rem] text-faint tabular-nums">
                      {done}/{p.tasks.length}
                    </span>
                  )}
                </div>
                {p.tasks.length > 0 && (
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-hover">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${(done / p.tasks.length) * 100}%` }}
                    />
                  </div>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
