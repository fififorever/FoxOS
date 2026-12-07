import { useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  FolderOpen,
  Lightbulb,
  Link2,
  MoreHorizontal,
  NotebookPen,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { uid } from '@/lib/id'
import { formatDate, cn } from '@/lib/format'
import { relativeDay, toDateString } from '@/lib/dates'
import { launchApp } from '@/os/launch'
import { useNotes } from '@/os/notes/store'
import { PROJECT_STATUSES, type Project, type ProjectStatus } from '@/os/personal/models'
import {
  abandonProject,
  ensureProjectFolder,
  logProjectActivity,
  pickFiles,
  PROJECT_STATUS_LABELS,
  projectLastActivity,
  projectRelations,
  setProjectStatus,
} from '@/os/personal/services'
import { ideaStore, projectStore } from '@/os/personal/stores'
import type { RecordKind } from '@/os/personal/links'
import { useContextMenu } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { Button, IconButton, Select, TextInput } from '@/shell/ui/controls'
import { AttachmentStrip, Field, RecordChip, SectionTitle, TagInput, TextArea } from '@/shell/ui/personal'
import { CommitList } from '@/apps/developer/CommitList'
import { useProjectRepos } from '@/apps/developer/gitea'
import { newJournalEntryFor, openProjectFolder, projectMenu } from './shared'

function Card({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-xl border border-line bg-hover/30 p-4', className)}>
      <SectionTitle action={action}>{title}</SectionTitle>
      {children}
    </section>
  )
}

/** Small "type and press Enter" input used for tasks, milestones and activity lines. */
function AddLine({ placeholder, onAdd }: { placeholder: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        onAdd(text.trim())
        setText('')
      }}
    >
      <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
      <Button type="submit" disabled={!text.trim()}>
        <Plus size={13} /> Add
      </Button>
    </form>
  )
}

export function ProjectWorkspace({
  project,
  ready,
  onDeleted,
}: {
  project: Project
  ready: boolean
  onDeleted: () => void
}) {
  useNotes((s) => s.notes)
  const [showDoneTasks, setShowDoneTasks] = useState(false)
  const update = (change: Partial<Project> | ((p: Project) => Partial<Project>)) =>
    projectStore.update(project.id, change)
  const relations = projectRelations(project.id)
  const repos = useProjectRepos(project)
  const last = ready ? projectLastActivity(project) : project.modified

  const changeStatus = async (status: ProjectStatus) => {
    if (status === 'abandoned') await abandonProject(project.id)
    else setProjectStatus(project.id, status)
  }

  // ---- tasks ----
  const openTasks = project.tasks.filter((t) => !t.done)
  const doneTasks = project.tasks.filter((t) => t.done)
  const addTask = (text: string) =>
    update((p) => ({ tasks: [...p.tasks, { id: uid(), text, done: false, created: Date.now(), completedAt: null }] }))
  const toggleTask = (id: string) => {
    const task = project.tasks.find((t) => t.id === id)
    if (!task) return
    update((p) => ({
      tasks: p.tasks.map((t) => (t.id === id ? { ...t, done: !t.done, completedAt: t.done ? null : Date.now() } : t)),
    }))
    if (!task.done) logProjectActivity(project.id, `Completed: ${task.text}`)
  }
  const moveTask = (id: string, delta: number) =>
    update((p) => {
      const tasks = [...p.tasks]
      const open = tasks.filter((t) => !t.done)
      const index = open.findIndex((t) => t.id === id)
      const target = open[index + delta]
      if (!target) return {}
      const a = tasks.findIndex((t) => t.id === id)
      const b = tasks.findIndex((t) => t.id === target.id)
      ;[tasks[a], tasks[b]] = [tasks[b], tasks[a]]
      return { tasks }
    })

  // ---- quick actions ----
  const newNote = () => {
    const note = useNotes.getState().create({ title: `${project.name} notes`, projectId: project.id })
    logProjectActivity(project.id, `Note created: ${note.title}`)
    launchApp('notes', { noteId: note.id })
  }
  const captureIdea = async () => {
    const body = await dialogs.prompt('Capture an idea', {
      multiline: true,
      confirmLabel: 'Save idea',
      message: `It will be linked to ${project.name}.`,
    })
    if (!body?.trim()) return
    ideaStore.create({ body: body.trim(), projectId: project.id })
    logProjectActivity(project.id, 'Idea captured')
  }
  const attach = async () => {
    const folder = (await ensureProjectFolder(project)) ?? '/Documents/Projects'
    const paths = await pickFiles({ uploadDir: folder })
    if (paths.length === 0) return
    update((p) => ({ files: [...p.files, ...paths.filter((x) => !p.files.includes(x))] }))
    logProjectActivity(project.id, `Attached ${paths.length} file${paths.length === 1 ? '' : 's'}`)
  }
  const addLink = async () => {
    const url = await dialogs.prompt('Add link', { message: 'Paste a URL (https://...).', confirmLabel: 'Next' })
    if (!url?.trim()) return
    const normalized = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`
    const title =
      (await dialogs.prompt('Link title', {
        defaultValue: normalized.replace(/^https?:\/\//, ''),
        confirmLabel: 'Add link',
      })) ?? normalized
    update((p) => ({ links: [...p.links, { id: uid(), title: title.trim() || normalized, url: normalized }] }))
  }

  const related: { kind: RecordKind; label: string; ids: string[] }[] = [
    { kind: 'note', label: 'notes', ids: relations.notes.map((n) => n.id) },
    { kind: 'idea', label: 'ideas', ids: relations.ideas.map((i) => i.id) },
    { kind: 'journal', label: 'journal entries', ids: relations.journal.map((j) => j.id) },
    { kind: 'memory', label: 'memories', ids: relations.memories.map((m) => m.id) },
    { kind: 'devnote', label: 'developer notes', ids: relations.devNotes.map((d) => d.id) },
    { kind: 'snippet', label: 'snippets', ids: relations.snippets.map((s) => s.id) },
    { kind: 'codemuseum', label: 'Code Museum entries', ids: relations.codeMuseum.map((c) => c.id) },
  ]
  const relatedTotal = related.reduce((sum, r) => sum + r.ids.length, 0)

  return (
    <div className="h-full overflow-y-auto">
      {/* Header */}
      <div className="border-b border-line px-7 pt-6 pb-4 @max-2xl/app:px-4">
        <div className="flex items-start gap-3 @max-2xl/app:flex-wrap">
          <input
            value={project.name}
            onChange={(e) => update({ name: e.target.value })}
            aria-label="Project name"
            className="min-w-0 flex-1 bg-transparent text-[1.5rem] font-semibold outline-none @max-2xl/app:basis-full"
          />
          <Select
            value={project.status}
            onChange={(e) => void changeStatus(e.target.value as ProjectStatus)}
            aria-label="Status"
          >
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <IconButton
            aria-label="More actions"
            title="More actions"
            className="h-8 w-8"
            onClick={(e) =>
              useContextMenu.getState().open(
                e.clientX,
                e.clientY + 12,
                projectMenu(project, () => undefined, onDeleted),
              )
            }
          >
            <MoreHorizontal size={16} />
          </IconButton>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 text-[0.76rem] text-faint">
          <span>Started {formatDate(project.created)}</span>
          <span>Last activity {relativeDay(toDateString(last))}</span>
          {project.targetDate && (
            <span>
              Target {project.targetDate} ({relativeDay(project.targetDate)})
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => newJournalEntryFor(project)}>
            <BookOpen size={13} /> Journal entry
          </Button>
          <Button onClick={newNote}>
            <NotebookPen size={13} /> New note
          </Button>
          <Button onClick={() => void captureIdea()}>
            <Lightbulb size={13} /> Capture idea
          </Button>
          <Button onClick={() => void openProjectFolder(project)}>
            <FolderOpen size={13} /> Open in Files
          </Button>
        </div>
      </div>

      <div className="grid gap-4 p-6 @min-5xl/app:grid-cols-[1fr_340px] @max-2xl/app:p-4">
        <div className="min-w-0 space-y-4">
          <Card title="Description">
            <TextArea
              value={project.description}
              onChange={(e) => update({ description: e.target.value })}
              rows={4}
              placeholder="What is this project?"
            />
            <div className="mt-3 grid gap-3 @min-2xl/app:grid-cols-[1fr_180px]">
              <Field label="Tags">
                <TagInput tags={project.tags} onChange={(tags) => update({ tags })} />
              </Field>
              <Field label="Target date">
                <TextInput
                  type="date"
                  value={project.targetDate ?? ''}
                  onChange={(e) => update({ targetDate: e.target.value || null })}
                />
              </Field>
            </div>
          </Card>

          <Card
            title={`Next · ${openTasks.length} open`}
            action={
              doneTasks.length > 0 && (
                <button
                  type="button"
                  className="text-[0.74rem] text-faint hover:text-fg"
                  onClick={() => setShowDoneTasks(!showDoneTasks)}
                >
                  {showDoneTasks ? 'Hide' : 'Show'} {doneTasks.length} done
                </button>
              )
            }
          >
            {openTasks.length === 0 && (
              <div className="py-1 text-[0.8rem] text-faint">Nothing queued. What's the next step?</div>
            )}
            {[...openTasks, ...(showDoneTasks ? doneTasks : [])].map((task, index) => (
              <div key={task.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-hover">
                <button
                  type="button"
                  aria-label={task.done ? 'Mark not done' : 'Mark done'}
                  onClick={() => toggleTask(task.id)}
                  className={cn(
                    'flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md ring-1',
                    task.done ? 'bg-accent text-accent-fg ring-accent' : 'ring-line-strong hover:ring-accent',
                  )}
                >
                  {task.done && <Check size={12} />}
                </button>
                <span className={cn('min-w-0 flex-1 text-[0.86rem]', task.done && 'text-faint line-through')}>
                  {task.text}
                </span>
                {!task.done && (
                  <span className="hidden gap-0.5 group-hover:flex">
                    <IconButton aria-label="Move up" disabled={index === 0} onClick={() => moveTask(task.id, -1)}>
                      <ArrowUp size={13} />
                    </IconButton>
                    <IconButton
                      aria-label="Move down"
                      disabled={index === openTasks.length - 1}
                      onClick={() => moveTask(task.id, 1)}
                    >
                      <ArrowDown size={13} />
                    </IconButton>
                  </span>
                )}
                <IconButton
                  aria-label="Delete task"
                  className="hidden group-hover:inline-flex"
                  onClick={() => update((p) => ({ tasks: p.tasks.filter((t) => t.id !== task.id) }))}
                >
                  <Trash2 size={13} />
                </IconButton>
              </div>
            ))}
            <AddLine placeholder="Add a task" onAdd={addTask} />
          </Card>

          <Card title="Milestones">
            {project.milestones.length === 0 && <div className="py-1 text-[0.8rem] text-faint">No milestones yet.</div>}
            {project.milestones.map((m) => (
              <div key={m.id} className="group flex items-center gap-2 py-1">
                <button
                  type="button"
                  aria-label={m.done ? 'Mark not reached' : 'Mark reached'}
                  onClick={() => {
                    update((p) => ({
                      milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)),
                    }))
                    if (!m.done) logProjectActivity(project.id, `Milestone reached: ${m.title}`)
                  }}
                  className={cn(
                    'h-3.5 w-3.5 shrink-0 rotate-45 ring-2',
                    m.done ? 'bg-accent ring-accent' : 'ring-line-strong hover:ring-accent',
                  )}
                />
                <span className={cn('min-w-0 flex-1 text-[0.86rem]', m.done && 'text-muted')}>{m.title}</span>
                <input
                  type="date"
                  value={m.date ?? ''}
                  onChange={(e) =>
                    update((p) => ({
                      milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, date: e.target.value || null } : x)),
                    }))
                  }
                  className="rounded bg-transparent text-[0.76rem] text-faint outline-none"
                  aria-label="Milestone date"
                />
                <IconButton
                  aria-label="Delete milestone"
                  className="hidden group-hover:inline-flex"
                  onClick={() => update((p) => ({ milestones: p.milestones.filter((x) => x.id !== m.id) }))}
                >
                  <X size={13} />
                </IconButton>
              </div>
            ))}
            <AddLine
              placeholder="Add a milestone"
              onAdd={(title) =>
                update((p) => ({ milestones: [...p.milestones, { id: uid(), title, date: null, done: false }] }))
              }
            />
          </Card>

          {repos.map((repo) => (
            <Card
              key={repo.fullName}
              title={`Commits · ${repo.fullName}`}
              action={
                <button
                  type="button"
                  onClick={() => launchApp('developer', { section: 'repos', id: repo.fullName })}
                  className="text-[0.74rem] text-faint hover:text-fg"
                >
                  {repo.myCommits} by you · View all
                </button>
              }
            >
              <CommitList fullName={repo.fullName} limit={8} />
            </Card>
          ))}

          <Card title="Recent activity">
            <AddLine
              placeholder="Log what you did, e.g. Redesigned the launcher"
              onAdd={(text) => logProjectActivity(project.id, text)}
            />
            <ul className="mt-3 space-y-1.5">
              {project.activity.length === 0 && <li className="text-[0.8rem] text-faint">No activity yet.</li>}
              {project.activity.slice(0, 15).map((a, i) => (
                <li key={`${a.at}-${i}`} className="flex gap-3 text-[0.84rem]">
                  <span className="w-24 shrink-0 text-[0.74rem] text-faint">{relativeDay(toDateString(a.at))}</span>
                  <span className="min-w-0 flex-1">{a.text}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card title={`Related · ${relatedTotal}`}>
            {relatedTotal === 0 && (
              <div className="text-[0.8rem] text-faint">
                Nothing links here yet. Journal entries, notes, ideas and memories can all point to this project.
              </div>
            )}
            <div className="space-y-3">
              {related
                .filter((r) => r.ids.length > 0)
                .map((r) => (
                  <div key={r.kind}>
                    <div className="mb-1.5 text-[0.76rem] text-muted">
                      {r.ids.length} {r.label}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.ids.slice(0, 8).map((id) => (
                        <RecordChip key={id} refTo={{ kind: r.kind, id }} />
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          <Card title="Files">
            <AttachmentStrip
              paths={project.files}
              onAdd={() => void attach()}
              onRemove={(path) => update((p) => ({ files: p.files.filter((f) => f !== path) }))}
            />
          </Card>

          <Card
            title="Links"
            action={
              <button
                type="button"
                onClick={() => void addLink()}
                className="flex items-center gap-1 text-[0.74rem] text-faint hover:text-fg"
              >
                <Plus size={12} /> Add
              </button>
            }
          >
            {project.links.length === 0 && (
              <div className="text-[0.8rem] text-faint">No links. Repos, docs, sites...</div>
            )}
            {project.links.map((link) => (
              <div key={link.id} className="group flex items-center gap-2 py-1">
                <Link2 size={13} className="shrink-0 text-faint" />
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="min-w-0 flex-1 truncate text-[0.84rem] hover:text-accent hover:underline"
                  title={link.url}
                >
                  {link.title}
                </a>
                <IconButton
                  aria-label="Remove link"
                  className="hidden group-hover:inline-flex"
                  onClick={() => update((p) => ({ links: p.links.filter((l) => l.id !== link.id) }))}
                >
                  <X size={13} />
                </IconButton>
              </div>
            ))}
          </Card>

          {project.epitaph && (
            <Card title="Epitaph" className="border-stone-500/30 bg-stone-500/10">
              <p className="text-[0.84rem]">
                <span className="text-faint">Why: </span>
                {project.epitaph.reason || 'Not recorded'}
              </p>
              {project.epitaph.lesson && (
                <p className="mt-1 text-[0.84rem]">
                  <span className="text-faint">Lesson: </span>
                  {project.epitaph.lesson}
                </p>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
