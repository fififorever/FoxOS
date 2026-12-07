import { addDays, fromDateString, toDateString, today } from '@/lib/dates'
import { useNotes } from '../notes/store'
import { ideaTitle, type RecordKind } from './links'
import type { DateString, Project } from './models'
import { projectLastActivity } from './services'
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
import { appointmentStore, checkInStore, goalEntryStore, goalStore, medicationStore, medLogStore } from '../care/stores'

/**
 * Statistics derived only from data FoxOS actually stores. Every number here can be traced
 * back to records; nothing is estimated. Callers must load the stores first (loadPersonalData).
 */

export type ActivityEvent = {
  kind: RecordKind
  id: string
  title: string
  at: number
  action: 'created' | 'edited' | 'project'
  projectId: string | null
}

/** Every create/edit timestamp FoxOS knows about, plus project activity feeds. Newest first. */
export function collectActivity(): ActivityEvent[] {
  const events: ActivityEvent[] = []
  const push = (
    kind: ActivityEvent['kind'],
    id: string,
    title: string,
    created: number,
    modified: number,
    projectId: string | null = null,
  ) => {
    events.push({ kind, id, title, at: created, action: 'created', projectId })
    // Count an edit only when it happened meaningfully later than creation.
    if (modified - created > 60_000) events.push({ kind, id, title, at: modified, action: 'edited', projectId })
  }
  for (const n of useNotes.getState().notes) push('note', n.id, n.title, n.created, n.modified, n.projectId ?? null)
  for (const j of journalStore.getState().items)
    push('journal', j.id, j.title || `Journal, ${j.date}`, j.created, j.modified, j.projectId)
  for (const m of memoryStore.getState().items)
    push('memory', m.id, m.title || 'Untitled memory', m.created, m.modified, m.projectIds[0] ?? null)
  for (const i of ideaStore.getState().items) push('idea', i.id, ideaTitle(i), i.created, i.modified, i.projectId)
  for (const d of devNoteStore.getState().items)
    push('devnote', d.id, d.title || 'Developer note', d.created, d.modified, d.projectId)
  for (const s of snippetStore.getState().items) push('snippet', s.id, s.title, s.created, s.modified, s.projectId)
  for (const c of codeMuseumStore.getState().items)
    push('codemuseum', c.id, c.title, c.created, c.modified, c.projectId)
  for (const c of capsuleStore.getState().items) push('capsule', c.id, c.title || 'Future letter', c.created, c.created)
  for (const m of museumStore.getState().items) push('museum', m.id, m.title, m.created, m.modified)
  for (const c of checkInStore.getState().items)
    push('checkin', c.id, `Check-in: mood ${c.mood}/5`, c.created, c.modified)
  for (const m of medicationStore.getState().items) push('medication', m.id, m.name, m.created, m.modified)
  for (const a of appointmentStore.getState().items) push('appointment', a.id, a.title, a.created, a.modified)
  for (const g of goalStore.getState().items) push('goal', g.id, g.name, g.created, g.modified)
  for (const p of projectStore.getState().items) {
    events.push({ kind: 'project', id: p.id, title: p.name, at: p.created, action: 'created', projectId: p.id })
    for (const a of p.activity)
      events.push({
        kind: 'project',
        id: p.id,
        title: `${p.name}: ${a.text}`,
        at: a.at,
        action: 'project',
        projectId: p.id,
      })
  }
  return events.sort((a, b) => b.at - a.at)
}

export function eventsBetween(events: ActivityEvent[], from: number, to: number): ActivityEvent[] {
  return events.filter((e) => e.at >= from && e.at < to)
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Index with the highest count, or null when everything is zero. */
function peak(counts: number[]): number | null {
  const max = Math.max(...counts)
  return max > 0 ? counts.indexOf(max) : null
}

export function weekdayCounts(events: ActivityEvent[]): number[] {
  const counts = Array(7).fill(0)
  for (const e of events) counts[new Date(e.at).getDay()]++
  return counts
}

export function monthCounts(events: ActivityEvent[]): number[] {
  const counts = Array(12).fill(0)
  for (const e of events) counts[new Date(e.at).getMonth()]++
  return counts
}

/** Number of events per local day, for heatmaps. */
export function dailyCounts(events: ActivityEvent[]): Map<DateString, number> {
  const map = new Map<DateString, number>()
  for (const e of events) {
    const day = toDateString(e.at)
    map.set(day, (map.get(day) ?? 0) + 1)
  }
  return map
}

/** Journal streaks: consecutive days that have at least one journal entry. */
export function journalStreaks(): { current: number; longest: number } {
  const days = new Set(journalStore.getState().items.map((j) => j.date))
  let longest = 0
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue // not the start of a run
    let length = 1
    while (days.has(addDays(day, length))) length++
    longest = Math.max(longest, length)
  }
  // The current streak may end today or yesterday (today's entry may not be written yet).
  let cursor = days.has(today()) ? today() : addDays(today(), -1)
  let current = 0
  while (days.has(cursor)) {
    current++
    cursor = addDays(cursor, -1)
  }
  return { current, longest }
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

export type LifeStats = {
  counts: Record<
    | 'journal'
    | 'memories'
    | 'ideas'
    | 'projects'
    | 'notes'
    | 'capsules'
    | 'snippets'
    | 'codeMuseum'
    | 'devNotes'
    | 'exhibits'
    | 'checkIns'
    | 'medications'
    | 'dosesTaken'
    | 'appointments'
    | 'goals'
    | 'goalEntries',
    number
  >
  projectsByStatus: Record<Project['status'], number>
  ideasByStatus: Record<string, number>
  journalWords: number
  streak: { current: number; longest: number }
  mostActiveWeekday: string | null
  mostActiveMonth: string | null
  firstActivity: number | null
  activeDays: number
}

export function lifeStats(): LifeStats {
  const events = collectActivity()
  const projects = projectStore.getState().items
  const ideas = ideaStore.getState().items
  const projectsByStatus = { idea: 0, planning: 0, active: 0, paused: 0, completed: 0, abandoned: 0, archived: 0 }
  for (const p of projects) projectsByStatus[p.status]++
  const ideasByStatus: Record<string, number> = {}
  for (const i of ideas) ideasByStatus[i.status] = (ideasByStatus[i.status] ?? 0) + 1
  const weekday = peak(weekdayCounts(events))
  const month = peak(monthCounts(events))
  return {
    counts: {
      journal: journalStore.getState().items.length,
      memories: memoryStore.getState().items.length,
      ideas: ideas.length,
      projects: projects.length,
      notes: useNotes.getState().notes.length,
      capsules: capsuleStore.getState().items.length,
      snippets: snippetStore.getState().items.length,
      codeMuseum: codeMuseumStore.getState().items.length,
      devNotes: devNoteStore.getState().items.length,
      exhibits: museumStore.getState().items.length,
      checkIns: checkInStore.getState().items.length,
      medications: medicationStore.getState().items.length,
      dosesTaken: medLogStore.getState().items.filter((l) => l.status === 'TAKEN').length,
      appointments: appointmentStore.getState().items.length,
      goals: goalStore.getState().items.length,
      goalEntries: goalEntryStore.getState().items.length,
    },
    projectsByStatus,
    ideasByStatus,
    journalWords: journalStore.getState().items.reduce((sum, j) => sum + countWords(j.body), 0),
    streak: journalStreaks(),
    mostActiveWeekday: weekday === null ? null : WEEKDAYS[weekday],
    mostActiveMonth: month === null ? null : MONTHS[month],
    firstActivity: events.length ? events[events.length - 1].at : null,
    activeDays: dailyCounts(events).size,
  }
}

// ---- Weekly recap facts --------------------------------------------------------

export type RecapFacts = {
  from: DateString
  to: DateString
  created: { journal: number; ideas: number; memories: number; notes: number; projects: number; devNotes: number }
  /** Projects with at least one event in the window, busiest first. */
  busyProjects: { id: string; name: string; status: Project['status']; events: number }[]
  /** Active/paused/planning project untouched for 14+ days, the longest-untouched one. */
  untouchedProject: { id: string; name: string; days: number } | null
  /** A memory dated inside the window. */
  memoryThisWeek: { id: string; title: string; date: DateString } | null
  journalDays: number
  tasksCompleted: number
}

/** Facts about the 7 days ending on `end` (inclusive). Only counts stored data. */
export function weeklyRecapFacts(end: DateString = today()): RecapFacts {
  const from = addDays(end, -6)
  const start = fromDateString(from).getTime()
  const stop = fromDateString(addDays(end, 1)).getTime()
  const inWindow = (t: number) => t >= start && t < stop
  const events = eventsBetween(collectActivity(), start, stop)

  const projectEvents = new Map<string, number>()
  for (const e of events) if (e.projectId) projectEvents.set(e.projectId, (projectEvents.get(e.projectId) ?? 0) + 1)
  const projects = projectStore.getState().items
  const busyProjects = Array.from(projectEvents, ([id, count]) => ({
    project: projects.find((p) => p.id === id),
    count,
  }))
    .filter((x): x is { project: Project; count: number } => !!x.project)
    .sort((a, b) => b.count - a.count)
    .map(({ project, count }) => ({ id: project.id, name: project.name, status: project.status, events: count }))

  const stale = projects
    .filter((p) => p.status === 'active' || p.status === 'paused' || p.status === 'planning')
    .map((p) => ({ p, last: projectLastActivity(p) }))
    .filter(({ last }) => stop - last > 14 * 86_400_000)
    .sort((a, b) => a.last - b.last)[0]

  const memory = memoryStore
    .getState()
    .items.filter((m) => m.date >= from && m.date <= end)
    .sort((a, b) => b.importance - a.importance)[0]

  const journal = journalStore.getState().items
  return {
    from,
    to: end,
    created: {
      journal: journal.filter((j) => inWindow(j.created)).length,
      ideas: ideaStore.getState().items.filter((i) => inWindow(i.created)).length,
      memories: memoryStore.getState().items.filter((m) => inWindow(m.created)).length,
      notes: useNotes.getState().notes.filter((n) => inWindow(n.created)).length,
      projects: projects.filter((p) => inWindow(p.created)).length,
      devNotes: devNoteStore.getState().items.filter((d) => inWindow(d.created)).length,
    },
    busyProjects,
    untouchedProject: stale
      ? { id: stale.p.id, name: stale.p.name, days: Math.floor((stop - stale.last) / 86_400_000) }
      : null,
    memoryThisWeek: memory ? { id: memory.id, title: memory.title, date: memory.date } : null,
    journalDays: new Set(journal.filter((j) => j.date >= from && j.date <= end).map((j) => j.date)).size,
    tasksCompleted: projects.reduce(
      (sum, p) => sum + p.tasks.filter((t) => t.completedAt && inWindow(t.completedAt)).length,
      0,
    ),
  }
}

/** Memories from this calendar day in earlier years ("on this day"). */
export function onThisDay(date: DateString = today()) {
  const monthDay = date.slice(5)
  return memoryStore.getState().items.filter((m) => m.date.slice(5) === monthDay && m.date < date)
}
