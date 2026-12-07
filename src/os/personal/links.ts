import {
  BookHeart,
  BookOpen,
  CalendarClock,
  Code2,
  HeartPulse,
  Pill,
  Target,
  FileText,
  FolderKanban,
  Hourglass,
  Landmark,
  Lightbulb,
  ScrollText,
  Sparkles,
  StickyNote,
  type LucideIcon,
} from 'lucide-react'
import { fs } from '../fs/service'
import { launchApp, openPath } from '../launch'
import { appointmentStore, checkInStore, goalStore, medicationStore } from '../care/stores'
import { useNotes } from '../notes/store'
import {
  capsuleStore,
  codeMuseumStore,
  devNoteStore,
  ideaStore,
  journalStore,
  memoryStore,
  museumStore,
  projectStore,
  snippetStore,
} from './stores'
import { reminderStore } from '../reminders/store'

/** Anything in FoxOS that another record can point to or that search can return. */
export type RecordKind =
  | 'note'
  | 'reminder'
  | 'journal'
  | 'memory'
  | 'idea'
  | 'project'
  | 'capsule'
  | 'snippet'
  | 'codemuseum'
  | 'devnote'
  | 'museum'
  | 'file'
  // Care
  | 'medication'
  | 'appointment'
  | 'goal'
  | 'checkin'

export type RecordRef = { kind: RecordKind; id: string }

type KindInfo = { label: string; icon: LucideIcon; appId: string }

export const RECORD_KINDS: Record<RecordKind, KindInfo> = {
  note: { label: 'Note', icon: StickyNote, appId: 'notes' },
  reminder: { label: 'Task', icon: CalendarClock, appId: 'reminders' },
  journal: { label: 'Journal entry', icon: BookOpen, appId: 'journal' },
  memory: { label: 'Memory', icon: BookHeart, appId: 'memories' },
  idea: { label: 'Idea', icon: Lightbulb, appId: 'ideas' },
  project: { label: 'Project', icon: FolderKanban, appId: 'projects' },
  capsule: { label: 'Future letter', icon: Hourglass, appId: 'capsules' },
  snippet: { label: 'Snippet', icon: Code2, appId: 'developer' },
  codemuseum: { label: 'Code collection entry', icon: Sparkles, appId: 'developer' },
  devnote: { label: 'Developer note', icon: ScrollText, appId: 'developer' },
  museum: { label: 'Collection', icon: Landmark, appId: 'museum' },
  file: { label: 'File', icon: FileText, appId: 'files' },
  medication: { label: 'Medication', icon: Pill, appId: 'medications' },
  appointment: { label: 'Appointment', icon: CalendarClock, appId: 'appointments' },
  goal: { label: 'Daily goal', icon: Target, appId: 'goals' },
  checkin: { label: 'Check-in', icon: HeartPulse, appId: 'wellbeing' },
}

/** Opens a record in the app that owns it. For files, `id` is the path. */
export function openRecord(ref: RecordRef): void {
  switch (ref.kind) {
    case 'note':
      launchApp('notes', { noteId: ref.id })
      return
    case 'file':
      openPath(ref.id)
      return
    case 'snippet':
      launchApp('developer', { section: 'snippets', id: ref.id })
      return
    case 'codemuseum':
      launchApp('developer', { section: 'museum', id: ref.id })
      return
    case 'devnote': {
      const note = devNoteStore.get(ref.id)
      launchApp('developer', { section: note?.kind === 'architecture' ? 'architecture' : 'journal', id: ref.id })
      return
    }
    default:
      launchApp(RECORD_KINDS[ref.kind].appId, { id: ref.id })
  }
}

/** Human-readable title for a record (stores must be loaded for non-file kinds). */
export function recordTitle(ref: RecordRef): string {
  switch (ref.kind) {
    case 'reminder':
      return reminderStore.get(ref.id)?.title || 'Missing reminder'
    case 'note':
      return useNotes.getState().notes.find((n) => n.id === ref.id)?.title ?? 'Missing note'
    case 'journal': {
      const entry = journalStore.get(ref.id)
      return entry ? entry.title || `Journal, ${entry.date}` : 'Missing entry'
    }
    case 'memory':
      return memoryStore.get(ref.id)?.title || 'Untitled memory'
    case 'idea': {
      const idea = ideaStore.get(ref.id)
      return idea ? ideaTitle(idea) : 'Missing idea'
    }
    case 'project':
      return projectStore.get(ref.id)?.name ?? 'Missing project'
    case 'capsule':
      return capsuleStore.get(ref.id)?.title || 'Future letter'
    case 'snippet':
      return snippetStore.get(ref.id)?.title ?? 'Missing snippet'
    case 'codemuseum':
      return codeMuseumStore.get(ref.id)?.title ?? 'Missing entry'
    case 'devnote':
      return devNoteStore.get(ref.id)?.title || 'Untitled developer note'
    case 'museum':
      return museumStore.get(ref.id)?.title ?? 'Missing exhibit'
    case 'file':
      return fs.stat(ref.id)?.name ?? ref.id
    case 'medication':
      return medicationStore.get(ref.id)?.name ?? 'Missing medication'
    case 'appointment':
      return appointmentStore.get(ref.id)?.title ?? 'Missing appointment'
    case 'goal':
      return goalStore.get(ref.id)?.name ?? 'Missing goal'
    case 'checkin':
      return `Check-in, ${checkInStore.get(ref.id)?.day ?? ref.id}`
  }
}

/** Ideas may have no title; fall back to the first line of the body. */
export function ideaTitle(idea: { title: string; body: string }): string {
  if (idea.title.trim()) return idea.title
  const firstLine = idea.body.trim().split('\n')[0] ?? ''
  return firstLine.length > 70 ? firstLine.slice(0, 67) + '...' : firstLine || 'Untitled idea'
}
