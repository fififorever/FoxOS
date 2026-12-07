import { matchesQuery, registerSearchProvider, snippetAround, type SearchResult } from '../search/service'
import { ideaTitle, openRecord, RECORD_KINDS, type RecordKind } from './links'
import type { BaseRecord } from './models'
import type { RecordStore } from './recordStore'
import { PROJECT_STATUS_LABELS } from './services'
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

/** Registers a personal record type with global search. */
function provide<T extends BaseRecord>(
  group: string,
  order: number,
  stores: RecordStore<T>[],
  kind: (record: T) => RecordKind,
  describe: (
    record: T,
    query: string,
  ) => { title: string; subtitle?: string; fields: Array<string | null | undefined> } | null,
) {
  registerSearchProvider({
    group,
    order,
    prepare: () => Promise.all(stores.map((s) => s.load())).then(() => undefined),
    search: (q) =>
      stores.flatMap((store) =>
        store.getState().items.flatMap((record): SearchResult[] => {
          const info = describe(record, q)
          if (!info || !matchesQuery(q, ...info.fields)) return []
          const ref = { kind: kind(record), id: record.id }
          return [
            {
              id: `${ref.kind}:${record.id}`,
              group,
              title: info.title,
              subtitle: info.subtitle,
              icon: RECORD_KINDS[ref.kind].icon,
              appId: RECORD_KINDS[ref.kind].appId,
              time: record.modified,
              open: () => openRecord(ref),
            },
          ]
        }),
      ),
  })
}

provide(
  'Projects',
  10,
  [projectStore],
  () => 'project',
  (p, q) => ({
    title: p.name,
    subtitle: `${PROJECT_STATUS_LABELS[p.status]}${p.description ? ' · ' + snippetAround(p.description, q, 70) : ''}`,
    fields: [p.name, p.description, ...p.tags, ...p.tasks.map((t) => t.text), p.epitaph?.reason, p.epitaph?.lesson],
  }),
)

provide(
  'Ideas',
  20,
  [ideaStore],
  () => 'idea',
  (i, q) => ({
    title: ideaTitle(i),
    subtitle: snippetAround(i.body, q),
    fields: [i.title, i.body, ...i.tags],
  }),
)

provide(
  'Reminders',
  22,
  [reminderStore],
  () => 'reminder',
  (r) => ({
    title: r.title,
    subtitle: [
      r.completedAt !== null
        ? 'Completed'
        : r.dueDate
          ? `Due ${r.dueDate}${r.dueTime ? ` ${r.dueTime}` : ''}`
          : 'No date',
      r.notes.slice(0, 70),
    ]
      .filter(Boolean)
      .join(' · '),
    fields: [r.title, r.notes, r.dueDate],
  }),
)

provide(
  'Journal',
  25,
  [journalStore],
  () => 'journal',
  (j, q) => ({
    title: j.title || `Journal, ${j.date}`,
    subtitle: `${j.date} · ${snippetAround(j.body, q, 70)}`,
    fields: [j.title, j.body, j.date, ...j.tags],
  }),
)

provide(
  'Memories',
  35,
  [memoryStore],
  () => 'memory',
  (m, q) => ({
    title: m.title || 'Untitled memory',
    subtitle: `${m.date} · ${snippetAround(m.description, q, 70)}`,
    fields: [m.title, m.description, m.location, m.date, ...m.tags, ...m.people],
  }),
)

// Locked capsules are searchable by title only, so search never leaks their contents early.
provide(
  'Future Letters',
  40,
  [capsuleStore],
  () => 'capsule',
  (c) => {
    const locked = c.unlockAt > Date.now()
    return {
      title: c.title || 'Future letter',
      subtitle: locked ? `Locked until ${new Date(c.unlockAt).toLocaleDateString()}` : 'Open',
      fields: locked ? [c.title] : [c.title, c.message],
    }
  },
)

provide(
  'Developer',
  45,
  [snippetStore],
  () => 'snippet',
  (r, q) => ({
    title: r.title,
    subtitle: `Snippet · ${r.language}${r.description ? ' · ' + snippetAround(r.description, q, 60) : ''}`,
    fields: [r.title, r.description, r.code, r.language, ...r.tags],
  }),
)

provide(
  'Developer',
  46,
  [codeMuseumStore],
  () => 'codemuseum',
  (r, q) => ({
    title: r.title,
    subtitle: `Code Collections · ${r.language} · ${snippetAround(r.whyInteresting || r.description, q, 60)}`,
    fields: [r.title, r.description, r.whyInteresting, r.code, r.language, ...r.tags],
  }),
)

provide(
  'Developer',
  47,
  [devNoteStore],
  () => 'devnote',
  (r, q) => ({
    title: r.title || 'Untitled developer note',
    subtitle: `${r.kind === 'architecture' ? 'Architecture' : 'Developer journal'} · ${snippetAround(r.body, q, 60)}`,
    fields: [r.title, r.body, r.category, ...r.tags],
  }),
)

provide(
  'Collections',
  50,
  [museumStore],
  () => 'museum',
  (m) => ({
    title: m.title,
    subtitle: `${m.items.length} item${m.items.length === 1 ? '' : 's'}${m.description ? ' · ' + m.description.slice(0, 60) : ''}`,
    fields: [
      m.title,
      m.description,
      ...m.items.map((i) => i.caption),
      ...m.items.map((i) => (i.kind === 'text' ? `${i.title} ${i.body}` : '')),
    ],
  }),
)
