import { Folder, FileText, type LucideIcon } from 'lucide-react'
import { launchIdForSearch, listApps } from '../apps/registry'
import { fs, TRASH_PATH } from '../fs/service'
import { isInside } from '../fs/path'
import { launchApp, openPath } from '../launch'
import { useNotes } from '../notes/store'
import { SETTINGS_SECTIONS } from '../settings/sections'
import { canUseApp } from '../auth'

export type SearchResult = {
  id: string
  group: string
  title: string
  subtitle?: string
  icon: LucideIcon
  /** App id whose tile styling the result borrows. */
  appId?: string
  /** Newer results rank higher within a group when relevance ties. */
  time?: number
  open: () => void
}

/**
 * A searchable domain. Providers are registered once at startup; global search, the Fox
 * assistant and app-level search all go through this registry instead of searching separately.
 */
export type SearchProvider = {
  group: string
  /** Lower comes first in global search results. */
  order: number
  /** Loads whatever the provider needs (e.g. lazy record stores) before searching. */
  prepare?: () => Promise<void>
  search: (query: string) => SearchResult[]
}

const providers: SearchProvider[] = []

export function registerSearchProvider(provider: SearchProvider): void {
  providers.push(provider)
  providers.sort((a, b) => a.order - b.order)
}

export function searchGroups(): string[] {
  return [...new Set(providers.map((p) => p.group))]
}

/** Makes sure every provider's data is loaded. Call before searching (e.g. when search opens). */
export async function prepareSearch(): Promise<void> {
  await Promise.all(providers.map((p) => p.prepare?.()))
}

/** Case-insensitive match of every query word against any of the fields. */
export function matchesQuery(query: string, ...fields: Array<string | undefined | null>): boolean {
  const haystack = fields.filter(Boolean).join('\n').toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word))
}

/** A short excerpt of `text` around the first query word. */
export function snippetAround(text: string, query: string, length = 90): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const word = query.toLowerCase().split(/\s+/).find(Boolean) ?? ''
  const at = word ? flat.toLowerCase().indexOf(word) : -1
  if (at < 0 || flat.length <= length) return flat.slice(0, length)
  const start = Math.max(0, at - 30)
  return (start > 0 ? '...' : '') + flat.slice(start, start + length) + (start + length < flat.length ? '...' : '')
}

/** Global search across every registered provider. */
export function searchFoxOS(query: string, perGroup = 6): SearchResult[] {
  const q = query.trim()
  if (!q) return []
  return providers.flatMap((p) =>
    p
      .search(q)
      .filter((r) => !r.appId || canUseApp(r.appId))
      .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
      .slice(0, perGroup),
  )
}

/** Searches only the given groups (used by Fox's structured tools). */
export function searchGroupsFor(query: string, groups: string[], limit = 20): SearchResult[] {
  return providers
    .filter((p) => groups.includes(p.group))
    .flatMap((p) => p.search(query.trim()).filter((r) => !r.appId || canUseApp(r.appId)))
    .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
    .slice(0, limit)
}

// ---- Core providers ------------------------------------------------------------

registerSearchProvider({
  group: 'Apps',
  order: 0,
  search: (q) =>
    listApps()
      .filter((app) => matchesQuery(q, app.name, app.description, ...(app.keywords ?? [])))
      .map((app) => ({
        id: `app:${app.id}`,
        group: 'Apps',
        title: app.name,
        subtitle: app.description,
        icon: app.icon,
        appId: app.id,
        open: () => launchApp(launchIdForSearch(app.id, q)),
      })),
})

registerSearchProvider({
  group: 'Settings',
  order: 1,
  search: (q) =>
    SETTINGS_SECTIONS.filter((s) => matchesQuery(q, s.label, s.description, ...s.keywords)).map((section) => ({
      id: `settings:${section.id}`,
      group: 'Settings',
      title: section.label,
      subtitle: section.description,
      icon: section.icon,
      appId: 'settings',
      open: () => launchApp('settings', { section: section.id }),
    })),
})

const fsResults = (q: string, kind: 'dir' | 'file') =>
  fs
    .search(q, 60)
    .filter((e) => e.kind === kind && !isInside(e.path, TRASH_PATH))
    .map((entry) => ({
      id: `fs:${entry.id}`,
      group: kind === 'dir' ? 'Folders' : 'Files',
      title: entry.name,
      subtitle: entry.path,
      icon: kind === 'dir' ? Folder : FileText,
      time: entry.modified,
      open: () => openPath(entry.path),
    }))

registerSearchProvider({ group: 'Folders', order: 60, search: (q) => fsResults(q, 'dir') })
registerSearchProvider({ group: 'Files', order: 61, search: (q) => fsResults(q, 'file') })

registerSearchProvider({
  group: 'Notes',
  order: 30,
  search: (q) =>
    useNotes
      .getState()
      .notes.filter((n) => matchesQuery(q, n.title, n.content))
      .map((note) => ({
        id: `note:${note.id}`,
        group: 'Notes',
        title: note.title,
        subtitle: snippetAround(note.content, q),
        icon: FileText,
        appId: 'notes',
        time: note.modified,
        open: () => launchApp('notes', { noteId: note.id }),
      })),
})
