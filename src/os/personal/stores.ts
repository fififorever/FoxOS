import { today } from '@/lib/dates'
import type {
  CodeMuseumEntry,
  DevActivity,
  DeveloperNote,
  Idea,
  JournalEntry,
  Memory,
  MuseumExhibit,
  Project,
  Routine,
  Snippet,
  TimeCapsule,
} from './models'
import { createRecordStore } from './recordStore'

/**
 * One store per personal record type. Apps read and write through these (usually via the
 * domain services in ./services) instead of talking to storage directly.
 */
export const journalStore = createRecordStore<JournalEntry>('journal', () => ({
  date: today(),
  title: '',
  body: '',
  mood: null,
  tags: [],
  attachments: [],
  projectId: null,
}))

export const memoryStore = createRecordStore<Memory>('memories', () => ({
  title: '',
  description: '',
  date: today(),
  tags: [],
  images: [],
  people: [],
  projectIds: [],
  journalIds: [],
  location: '',
  importance: 3,
}))

export const ideaStore = createRecordStore<Idea>('ideas', () => ({
  title: '',
  body: '',
  tags: [],
  status: 'inbox',
  projectId: null,
  archived: false,
  revisits: 0,
  lastVisited: Date.now(),
}))

export const projectStore = createRecordStore<Project>('projects', () => ({
  name: 'Untitled project',
  description: '',
  status: 'planning',
  tags: [],
  tasks: [],
  milestones: [],
  links: [],
  files: [],
  targetDate: null,
  activity: [],
  epitaph: null,
}))

export const routineStore = createRecordStore<Routine>('routines', () => ({
  name: 'New routine',
  kind: 'custom',
  steps: [],
  completedOn: null,
  completedSteps: [],
  order: Date.now(),
}))

export const capsuleStore = createRecordStore<TimeCapsule>('capsules', () => ({
  title: '',
  message: '',
  attachments: [],
  unlockAt: Date.now() + 365 * 86_400_000,
  openedAt: null,
}))

export const snippetStore = createRecordStore<Snippet>('snippets', () => ({
  title: 'Untitled snippet',
  description: '',
  language: 'typescript',
  code: '',
  tags: [],
  projectId: null,
}))

export const codeMuseumStore = createRecordStore<CodeMuseumEntry>('codemuseum', () => ({
  title: 'Untitled exhibit',
  language: 'typescript',
  code: '',
  description: '',
  whyInteresting: '',
  tags: [],
  date: today(),
  projectId: null,
}))

export const devNoteStore = createRecordStore<DeveloperNote>('devnotes', () => ({
  kind: 'journal',
  category: 'discovery',
  title: '',
  body: '',
  tags: [],
  projectId: null,
}))

export const devActivityStore = createRecordStore<DevActivity>('devactivity', () => ({
  date: today(),
  projectId: null,
  language: 'TypeScript',
  commits: 0,
  note: '',
}))

export const museumStore = createRecordStore<MuseumExhibit>('museum', () => ({
  title: 'Untitled exhibit',
  description: '',
  cover: null,
  items: [],
}))
