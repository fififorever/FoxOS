import { BookOpen, ExternalLink, FolderOpen, Archive, Trash2 } from 'lucide-react'
import type { ProjectStatus, Project } from '@/os/personal/models'
import { launchApp } from '@/os/launch'
import { ensureProjectFolder, PROJECT_STATUS_LABELS, setProjectStatus } from '@/os/personal/services'
import { projectStore } from '@/os/personal/stores'
import { separator, type MenuItem } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { cn } from '@/lib/format'

export const PROJECT_STATUS_COLORS: Record<ProjectStatus, string> = {
  idea: 'bg-amber-400/15 text-amber-400',
  planning: 'bg-sky-400/15 text-sky-400',
  active: 'bg-accent/15 text-accent',
  paused: 'bg-hover text-muted',
  completed: 'bg-emerald-400/15 text-emerald-400',
  abandoned: 'bg-stone-500/20 text-stone-400',
  archived: 'bg-hover text-faint',
}

export function ProjectStatusPill({ status }: { status: ProjectStatus }) {
  return (
    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[0.68rem] font-medium', PROJECT_STATUS_COLORS[status])}>
      {PROJECT_STATUS_LABELS[status]}
    </span>
  )
}

export async function openProjectFolder(project: Project) {
  const path = await ensureProjectFolder(project)
  if (path) launchApp('files', { path })
}

export function newJournalEntryFor(project: Project) {
  launchApp('journal', { new: '1', projectId: project.id })
}

export async function deleteProject(project: Project): Promise<boolean> {
  const ok = await dialogs.confirm(`Delete "${project.name}"?`, {
    message:
      'The project is deleted permanently. Linked notes, ideas, journal entries and files are kept, just no longer linked.',
    confirmLabel: 'Delete',
    danger: true,
  })
  if (ok) projectStore.remove(project.id)
  return ok
}

export function projectMenu(project: Project, open: () => void, onDeleted: () => void): MenuItem[] {
  return [
    { label: 'Open', icon: ExternalLink, action: open },
    { label: 'Open in Files', icon: FolderOpen, action: () => void openProjectFolder(project) },
    { label: 'Create Journal Entry', icon: BookOpen, action: () => newJournalEntryFor(project) },
    separator,
    {
      label: 'Archive',
      icon: Archive,
      disabled: project.status === 'archived',
      action: () => setProjectStatus(project.id, 'archived'),
    },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      action: () => void deleteProject(project).then((ok) => ok && onDeleted()),
    },
  ]
}
