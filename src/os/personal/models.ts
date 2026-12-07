/**
 * Personal-data models. Each record type lives in its own storage collection (see shared/storage.ts).
 * Relationships are stored as ids on the "child" side (e.g. JournalEntry.projectId) so the
 * related side can be derived with a query instead of kept in sync by hand.
 */

/** Fields every personal record has. Timestamps are epoch milliseconds. */
export type BaseRecord = {
  id: string
  created: number
  modified: number
}

/** Calendar date without time, "YYYY-MM-DD", in the user's local time zone. */
export type DateString = string

// ---- Journal -------------------------------------------------------------------

export type Mood = 'great' | 'good' | 'okay' | 'low' | 'bad'

export type JournalEntry = BaseRecord & {
  date: DateString
  title: string
  body: string
  mood: Mood | null
  tags: string[]
  /** FoxOS file paths. */
  attachments: string[]
  projectId: string | null
}

// ---- Memories ------------------------------------------------------------------

export type Memory = BaseRecord & {
  title: string
  description: string
  date: DateString
  tags: string[]
  /** FoxOS image file paths. */
  images: string[]
  people: string[]
  projectIds: string[]
  journalIds: string[]
  location: string
  /** 1 (minor) to 5 (life-defining). */
  importance: number
}

// ---- Ideas ---------------------------------------------------------------------

export const IDEA_STATUSES = ['inbox', 'interesting', 'planning', 'building', 'completed', 'abandoned'] as const
export type IdeaStatus = (typeof IDEA_STATUSES)[number]

export type Idea = BaseRecord & {
  /** May be empty: a quick capture is just a body. */
  title: string
  body: string
  tags: string[]
  status: IdeaStatus
  projectId: string | null
  archived: boolean
  /** How many times the idea was opened again after capture (drives the Thought Garden). */
  revisits: number
  lastVisited: number
}

// ---- Projects ------------------------------------------------------------------

export const PROJECT_STATUSES = ['idea', 'planning', 'active', 'paused', 'completed', 'abandoned', 'archived'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export type ProjectTask = { id: string; text: string; done: boolean; created: number; completedAt: number | null }
export type ProjectMilestone = { id: string; title: string; date: DateString | null; done: boolean }
export type ProjectLink = { id: string; title: string; url: string }
export type ProjectActivity = { at: number; text: string }

/** Filled in when a project is abandoned, for the Project Graveyard. */
export type ProjectEpitaph = { abandonedAt: number; reason: string; lesson: string; finalState: string }

export type Project = BaseRecord & {
  name: string
  description: string
  status: ProjectStatus
  tags: string[]
  tasks: ProjectTask[]
  milestones: ProjectMilestone[]
  links: ProjectLink[]
  /** FoxOS file or folder paths. */
  files: string[]
  targetDate: DateString | null
  /** Newest first, capped. Written by ProjectService when things happen to the project. */
  activity: ProjectActivity[]
  epitaph: ProjectEpitaph | null
}

// ---- Routines ------------------------------------------------------------------

export type RoutineStep = { id: string; text: string; enabled: boolean }

export type Routine = BaseRecord & {
  name: string
  kind: 'morning' | 'evening' | 'custom'
  steps: RoutineStep[]
  /** Step ids completed on `completedOn`. Progress resets on a new day. */
  completedOn: DateString | null
  completedSteps: string[]
  order: number
  /** Absent on older checklists, which remain unscheduled. */
  schedule?: { time: string; days: number[]; reminder: boolean; paused: boolean }
}

// ---- Time capsules -------------------------------------------------------------

export type TimeCapsule = BaseRecord & {
  title: string
  message: string
  /** FoxOS file paths. */
  attachments: string[]
  unlockAt: number
  openedAt: number | null
}

// ---- Developer -----------------------------------------------------------------

export type Snippet = BaseRecord & {
  title: string
  description: string
  language: string
  code: string
  tags: string[]
  projectId: string | null
}

export type CodeMuseumEntry = BaseRecord & {
  title: string
  language: string
  code: string
  description: string
  whyInteresting: string
  tags: string[]
  date: DateString
  projectId: string | null
}

export const DEV_NOTE_CATEGORIES = ['bug', 'fix', 'discovery', 'decision', 'reasoning'] as const
export type DevNoteCategory = (typeof DEV_NOTE_CATEGORIES)[number]

/** Developer journal entries and architecture documents (Markdown). */
export type DeveloperNote = BaseRecord & {
  kind: 'journal' | 'architecture'
  /** Only meaningful for journal entries. */
  category: DevNoteCategory | null
  title: string
  body: string
  tags: string[]
  projectId: string | null
}

/** Manually logged development activity (work that never reaches Gitea). */
export type DevActivity = BaseRecord & {
  date: DateString
  projectId: string | null
  language: string
  commits: number
  note: string
}

// ---- Museum --------------------------------------------------------------------

export type MuseumItem =
  | { id: string; kind: 'file'; path: string; caption: string; added: number }
  | { id: string; kind: 'memory'; memoryId: string; caption: string; added: number }
  | { id: string; kind: 'project'; projectId: string; caption: string; added: number }
  | { id: string; kind: 'text'; title: string; body: string; caption: string; added: number }

export type MuseumExhibit = BaseRecord & {
  title: string
  description: string
  /** Optional FoxOS image path used as the exhibit cover. */
  cover: string | null
  items: MuseumItem[]
}
