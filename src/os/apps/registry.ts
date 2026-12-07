import type { FileCategory } from '../fs/types'
import type { AppDefinition } from './types'
import { appDestination } from '@shared/apps'

const registry = new Map<string, AppDefinition>()

/** Decides whether the signed-in account may use an app (set in main.tsx, where the account store lives). */
let available: (app: AppDefinition) => boolean = () => true
export function setAppAvailability(rule: (app: AppDefinition) => boolean) {
  available = rule
}
export const isAppAvailable = (app: AppDefinition) => available(app)

export function registerApps(definitions: AppDefinition[]): void {
  for (const app of definitions) {
    if (registry.has(app.id)) throw new Error(`Duplicate app id "${app.id}"`)
    registry.set(app.id, app)
  }
}

export function getApp(id: string): AppDefinition | undefined {
  return registry.get(id)
}

export function listApps({ includeHidden = false } = {}): AppDefinition[] {
  return Array.from(registry.values()).filter((app) => (includeHidden || !app.hidden) && available(app))
}

export function appsThatOpen(category: FileCategory): AppDefinition[] {
  return listApps({ includeHidden: true }).filter((app) => app.opens?.includes(category))
}

/** Searching for a former app opens the matching section of its new home. */
export function launchIdForSearch(appId: string, query: string): string {
  const q = query.trim().toLowerCase()
  if (!q) return appId
  const aliases: Record<string, string[]> = {
    spotlight: ['spotlight'],
    stats: ['life stats'],
    garden: ['thought garden'],
    capsules: ['time capsule', 'time capsules'],
    museum: ['museum'],
    monitor: ['system monitor'],
    admin: ['management'],
    reset: ['reset'],
  }
  const candidates = listApps({ includeHidden: true }).filter((app) => appDestination(app.id)?.appId === appId)
  return (
    candidates.find((app) => [app.name, ...(aliases[app.id] ?? [])].some((name) => name.toLowerCase().includes(q)))
      ?.id ??
    candidates.find((app) => app.keywords?.some((keyword) => keyword.toLowerCase().includes(q)))?.id ??
    appId
  )
}
