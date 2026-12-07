import { attempt } from '../fs/actions'
import { categoryOf } from '../fs/mime'
import { joinPath } from '../fs/path'
import { fs, TRASH_PATH } from '../fs/service'
import type { Entry } from '../fs/types'
import { launchApp } from '../launch'
import { notify } from '../notifications/store'
import { useNotes } from '../notes/store'
import { dialogs } from '../ui/dialogs'
import { ideaTitle } from './links'
import type { Idea, JournalEntry, Memory, Project, ProjectStatus } from './models'
import { loadAll } from './recordStore'
import {
  codeMuseumStore,
  devNoteStore,
  ideaStore,
  journalStore,
  memoryStore,
  projectStore,
  snippetStore,
} from './stores'

/**
 * Cross-application operations on personal data. Apps call these instead of reaching into
 * another app's records, so relationships stay consistent.
 */

// ---- Projects ------------------------------------------------------------------

const ACTIVITY_LIMIT = 50

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  idea: 'Idea',
  planning: 'Planning',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  abandoned: 'Abandoned',
  archived: 'Archived',
}

/** Adds a line to a project's activity feed (and bumps its last-activity time). */
export function logProjectActivity(projectId: string | null | undefined, text: string): void {
  if (!projectId || !projectStore.get(projectId)) return
  projectStore.update(projectId, (p) => ({
    activity: [{ at: Date.now(), text }, ...p.activity].slice(0, ACTIVITY_LIMIT),
  }))
}

export function setProjectStatus(projectId: string, status: ProjectStatus): void {
  const project = projectStore.get(projectId)
  if (!project || project.status === status) return
  projectStore.update(projectId, (p) => ({
    status,
    // Leaving the graveyard keeps the epitaph only if it's going back there.
    epitaph: status === 'abandoned' ? p.epitaph : null,
    activity: [{ at: Date.now(), text: `Status changed to ${PROJECT_STATUS_LABELS[status]}` }, ...p.activity].slice(
      0,
      ACTIVITY_LIMIT,
    ),
  }))
}

/** Moves a project to the Graveyard, asking what happened and what was learned. */
export async function abandonProject(projectId: string): Promise<boolean> {
  const project = projectStore.get(projectId)
  if (!project) return false
  const reason = await dialogs.prompt(`Why was "${project.name}" abandoned?`, {
    multiline: true,
    confirmLabel: 'Next',
    message: 'This goes on its plaque in the Project Graveyard.',
  })
  if (reason === null) return false
  const lesson = (await dialogs.prompt('What did you learn?', { multiline: true, confirmLabel: 'Next' })) ?? ''
  const finalState =
    (await dialogs.prompt('What state was it left in?', {
      multiline: true,
      confirmLabel: 'Lay to rest',
      message: 'For example: "Login worked, nothing else did."',
    })) ?? ''
  setProjectStatus(projectId, 'abandoned')
  projectStore.update(projectId, {
    epitaph: { abandonedAt: Date.now(), reason: reason.trim(), lesson: lesson.trim(), finalState: finalState.trim() },
  })
  return true
}

/** Most recent moment anything happened in or around a project. */
export function projectLastActivity(project: Project): number {
  const related = projectRelations(project.id)
  return Math.max(
    project.modified,
    ...related.notes.map((n) => n.modified),
    ...related.ideas.map((i) => i.modified),
    ...related.journal.map((j) => j.modified),
    ...related.memories.map((m) => m.modified),
    ...related.devNotes.map((d) => d.modified),
  )
}

/** Everything that links to a project. Stores should be loaded (see loadAll). */
export function projectRelations(projectId: string) {
  return {
    notes: useNotes.getState().notes.filter((n) => n.projectId === projectId),
    ideas: ideaStore.getState().items.filter((i) => i.projectId === projectId),
    journal: journalStore.getState().items.filter((j) => j.projectId === projectId),
    memories: memoryStore.getState().items.filter((m) => m.projectIds.includes(projectId)),
    devNotes: devNoteStore.getState().items.filter((d) => d.projectId === projectId),
    snippets: snippetStore.getState().items.filter((s) => s.projectId === projectId),
    codeMuseum: codeMuseumStore.getState().items.filter((c) => c.projectId === projectId),
  }
}

/** /Documents/Projects/<name>, created on demand so a project has a home in Files. */
export async function ensureProjectFolder(project: Project): Promise<string | undefined> {
  const safe = project.name.replace(/[/\\]/g, '-').trim() || 'Untitled project'
  const path = joinPath('/Documents/Projects', safe)
  const ok = await attempt(async () => {
    await fs.mkdir(path, { recursive: true })
    return true
  })
  if (!ok) return undefined
  if (!project.files.includes(path)) projectStore.update(project.id, (p) => ({ files: [path, ...p.files] }))
  return path
}

// ---- Ideas ---------------------------------------------------------------------

/** Turns an idea into a new project and links them. Returns the project. */
export function ideaToProject(ideaId: string): Project | undefined {
  const idea = ideaStore.get(ideaId)
  if (!idea) return undefined
  if (idea.projectId && projectStore.get(idea.projectId)) return projectStore.get(idea.projectId)
  const project = projectStore.create({
    name: ideaTitle(idea),
    description: idea.body,
    tags: idea.tags,
    status: 'planning',
    activity: [{ at: Date.now(), text: 'Created from an idea' }],
  })
  ideaStore.update(ideaId, {
    projectId: project.id,
    status: idea.status === 'inbox' || idea.status === 'interesting' ? 'planning' : idea.status,
  })
  notify({
    title: 'Idea became a project',
    message: project.name,
    icon: 'projects',
    action: { label: 'Open', run: () => launchApp('projects', { id: project.id }) },
  })
  return project
}

/** Counts a revisit when an idea is opened again (at most once an hour). Feeds the Thought Garden. */
export function markIdeaVisited(idea: Idea): void {
  if (Date.now() - idea.lastVisited < 60 * 60 * 1000) return
  ideaStore.update(idea.id, (i) => ({ revisits: i.revisits + 1, lastVisited: Date.now() }))
}

// ---- Journal & memories --------------------------------------------------------

/** Creates a memory prefilled from a journal entry and linked back to it. */
export function memoryFromJournal(entryId: string): Memory | undefined {
  const entry = journalStore.get(entryId)
  if (!entry) return undefined
  const memory = memoryStore.create({
    title: entry.title || `Memory from ${entry.date}`,
    description: entry.body,
    date: entry.date,
    tags: entry.tags,
    images: entry.attachments.filter((p) => categoryOf(fs.stat(p)?.mime ?? '') === 'image'),
    projectIds: entry.projectId ? [entry.projectId] : [],
    journalIds: [entry.id],
  })
  logProjectActivity(entry.projectId, `Memory saved: ${memory.title}`)
  return memory
}

export function journalMarkdown(entry: JournalEntry): string {
  const lines = [`# ${entry.title || entry.date}`, '', `Date: ${entry.date}`]
  if (entry.mood) lines.push(`Mood: ${entry.mood}`)
  if (entry.tags.length) lines.push(`Tags: ${entry.tags.map((t) => `#${t}`).join(' ')}`)
  const project = entry.projectId ? projectStore.get(entry.projectId) : undefined
  if (project) lines.push(`Project: ${project.name}`)
  lines.push('', entry.body)
  if (entry.attachments.length) lines.push('', 'Attachments:', ...entry.attachments.map((p) => `- ${p}`))
  return lines.join('\n') + '\n'
}

/** Writes a record to a Markdown file under /Documents/<folder> and returns its path. */
export async function exportMarkdown(folder: string, name: string, markdown: string): Promise<string | undefined> {
  const dir = joinPath('/Documents', folder)
  return attempt(async () => {
    await fs.mkdir(dir, { recursive: true })
    const file = fs.uniqueName(dir, `${name.replace(/[/\\]/g, '-').trim() || 'Untitled'}.md`)
    const path = joinPath(dir, file)
    await fs.write(path, markdown)
    notify({
      title: 'Exported',
      message: `Saved to Documents/${folder}/${file}`,
      icon: 'files',
      tone: 'success',
      action: { label: 'Show', run: () => launchApp('files', { path: dir }) },
    })
    return path
  })
}

// ---- Pickers (shared by every app that links things) --------------------------

export async function pickProject(
  options: { title?: string; current?: string | null; allowNone?: boolean } = {},
): Promise<string | null | undefined> {
  await projectStore.load()
  const projects = projectStore
    .getState()
    .items.filter((p) => p.status !== 'archived')
    .sort((a, b) => b.modified - a.modified)
  const items = projects.map((p) => ({ id: p.id, label: p.name, detail: PROJECT_STATUS_LABELS[p.status] }))
  if (options.allowNone && options.current)
    items.unshift({ id: '__none__', label: 'No project', detail: 'Remove the link' })
  const picked = await dialogs.pick(options.title ?? 'Link to project', items, {
    emptyText: 'No projects yet. Create one in the Projects app.',
  })
  if (!picked) return undefined
  return picked[0] === '__none__' ? null : picked[0]
}

export async function pickProjects(selected: string[]): Promise<string[] | null> {
  await projectStore.load()
  const items = projectStore
    .getState()
    .items.sort((a, b) => b.modified - a.modified)
    .map((p) => ({ id: p.id, label: p.name, detail: PROJECT_STATUS_LABELS[p.status] }))
  return dialogs.pick('Related projects', items, {
    multiple: true,
    selected,
    confirmLabel: 'Save',
    emptyText: 'No projects yet.',
  })
}

export async function pickJournalEntries(selected: string[]): Promise<string[] | null> {
  await journalStore.load()
  const items = journalStore
    .getState()
    .items.sort((a, b) => b.date.localeCompare(a.date))
    .map((j) => ({ id: j.id, label: j.title || j.date, detail: `${j.date} · ${j.body.slice(0, 60)}` }))
  return dialogs.pick('Related journal entries', items, {
    multiple: true,
    selected,
    confirmLabel: 'Save',
    emptyText: 'No journal entries yet.',
  })
}

export async function pickMemory(): Promise<string | undefined> {
  await memoryStore.load()
  const items = memoryStore
    .getState()
    .items.sort((a, b) => b.date.localeCompare(a.date))
    .map((m) => ({ id: m.id, label: m.title || 'Untitled memory', detail: m.date }))
  return (await dialogs.pick('Choose a memory', items, { emptyText: 'No memories yet.' }))?.[0]
}

function allFiles(filter: (entry: Entry) => boolean): Entry[] {
  const out: Entry[] = []
  const walk = (dir: string) => {
    for (const entry of fs.listSync(dir)) {
      if (entry.path === TRASH_PATH) continue
      if (entry.kind === 'dir') walk(entry.path)
      else if (filter(entry)) out.push(entry)
    }
  }
  walk('/')
  return out.sort((a, b) => b.modified - a.modified)
}

/**
 * Lets the user attach files: either existing FoxOS files, or files uploaded from their
 * computer (saved into `uploadDir` first so every attachment is a real FoxOS file).
 */
export async function pickFiles(options: {
  imagesOnly?: boolean
  uploadDir: string
  title?: string
}): Promise<string[]> {
  const source = await dialogs.pick(options.title ?? 'Attach files', [
    { id: 'foxos', label: 'Choose from FoxOS files', detail: 'Anything already in Files' },
    { id: 'upload', label: 'Upload from this computer', detail: `Copied into ${options.uploadDir}` },
  ])
  if (!source) return []
  if (source[0] === 'foxos') {
    const files = allFiles((e) => !options.imagesOnly || categoryOf(e.mime) === 'image')
    const picked = await dialogs.pick(
      options.imagesOnly ? 'Choose images' : 'Choose files',
      files.map((f) => ({ id: f.path, label: f.name, detail: f.path })),
      {
        multiple: true,
        confirmLabel: 'Attach',
        emptyText: options.imagesOnly ? 'No images in FoxOS yet.' : 'No files in FoxOS yet.',
      },
    )
    return picked ?? []
  }
  return uploadFiles(options.uploadDir, options.imagesOnly ? 'image/*' : undefined)
}

function uploadFiles(dir: string, accept?: string): Promise<string[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    if (accept) input.accept = accept
    input.onchange = async () => {
      const paths: string[] = []
      const ready = await attempt(async () => {
        await fs.mkdir(dir, { recursive: true })
        return true
      })
      if (!ready) return resolve([])
      for (const file of Array.from(input.files ?? [])) {
        const path = joinPath(dir, fs.uniqueName(dir, file.name))
        const ok = await attempt(async () => {
          await fs.write(path, file.type.startsWith('text/') ? await file.text() : file)
          return true
        })
        if (ok) paths.push(path)
      }
      resolve(paths)
    }
    input.oncancel = () => resolve([])
    input.click()
  })
}

/** Loads every personal store plus notes, for cross-app features (search, stats, Fox). */
export async function loadPersonalData(): Promise<void> {
  await loadAll()
}
