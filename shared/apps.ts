/** Installed apps and access rules, shared by the shell and API. */
export const APP_CATALOG = {
  home: { id: 'home', name: 'Today', category: 'Personal' },
  notebook: { id: 'notebook', name: 'Notebook', category: 'Personal' },
  planner: { id: 'planner', name: 'Planner', category: 'Personal' },
  health: { id: 'health', name: 'Health', category: 'Care' },
  spotlight: { id: 'spotlight', name: 'Overview', category: 'Personal' },
  journal: { id: 'journal', name: 'Journal', category: 'Personal' },
  memories: { id: 'memories', name: 'Memories', category: 'Personal' },
  ideas: { id: 'ideas', name: 'Ideas', category: 'Personal' },
  projects: { id: 'projects', name: 'Projects', category: 'Personal' },
  routines: { id: 'routines', name: 'Routines', category: 'Personal' },
  capsules: { id: 'capsules', name: 'Future Letters', category: 'Personal' },
  stats: { id: 'stats', name: 'Activity', category: 'Personal' },
  fox: { id: 'fox', name: 'Fox', category: 'Personal' },
  workouts: { id: 'workouts', name: 'Workouts', category: 'Care' },
  medications: { id: 'medications', name: 'Medications', category: 'Care' },
  appointments: { id: 'appointments', name: 'Appointments', category: 'Care' },
  goals: { id: 'goals', name: 'Goals', category: 'Care' },
  wellbeing: { id: 'wellbeing', name: 'Wellbeing', category: 'Care' },
  sleep: { id: 'sleep', name: 'Sleep', category: 'Care' },
  developer: { id: 'developer', name: 'Developer Tools', category: 'Developer' },
  museum: { id: 'museum', name: 'Collections', category: 'Personal' },
  garden: { id: 'garden', name: 'Garden', category: 'Personal' },
  random: { id: 'random', name: 'Suggestions', category: 'Personal' },
  reset: { id: 'reset', name: 'Quick Routine', category: 'Personal' },
  files: { id: 'files', name: 'Files', category: 'System' },
  notes: { id: 'notes', name: 'Notes', category: 'Productivity' },
  reminders: { id: 'reminders', name: 'Reminders', category: 'Productivity' },
  editor: { id: 'editor', name: 'Text Editor', category: 'Productivity' },
  terminal: { id: 'terminal', name: 'Terminal', category: 'System' },
  viewer: { id: 'viewer', name: 'Image Viewer', category: 'Utilities' },
  calculator: { id: 'calculator', name: 'Calculator', category: 'Utilities' },
  anime: { id: 'anime', name: 'Anime', category: 'Playful' },
  widgets: { id: 'widgets', name: 'Widgets', category: 'Utilities' },
  admin: { id: 'admin', name: 'Administration', category: 'System' },
  monitor: { id: 'monitor', name: 'Diagnostics', category: 'System' },
  settings: { id: 'settings', name: 'Settings', category: 'System' },
  properties: { id: 'properties', name: 'Properties', category: 'System' },
} as const

export type AppId = keyof typeof APP_CATALOG
export type AppCategory = (typeof APP_CATALOG)[AppId]['category']
export type AppOverrides = Partial<Record<AppId, boolean>>

/** Former apps remain addressable as sections, including saved links and notifications. */
export const APP_DESTINATIONS = {
  spotlight: { appId: 'home', section: 'overview' },
  stats: { appId: 'home', section: 'activity' },
  random: { appId: 'home', section: 'suggestions' },
  notes: { appId: 'notebook', section: 'notes' },
  journal: { appId: 'notebook', section: 'journal' },
  ideas: { appId: 'notebook', section: 'ideas' },
  garden: { appId: 'notebook', section: 'garden' },
  reminders: { appId: 'planner', section: 'tasks' },
  projects: { appId: 'planner', section: 'projects' },
  routines: { appId: 'planner', section: 'routines' },
  goals: { appId: 'planner', section: 'goals' },
  appointments: { appId: 'planner', section: 'appointments' },
  reset: { appId: 'planner', section: 'quick-routine' },
  museum: { appId: 'memories', section: 'collections' },
  capsules: { appId: 'memories', section: 'letters' },
  medications: { appId: 'health', section: 'medications' },
  wellbeing: { appId: 'health', section: 'wellbeing' },
  sleep: { appId: 'health', section: 'sleep' },
  workouts: { appId: 'health', section: 'workouts' },
  editor: { appId: 'files', section: 'editor' },
  viewer: { appId: 'files', section: 'preview' },
  properties: { appId: 'files', section: 'details' },
  widgets: { appId: 'settings', section: 'widgets' },
  monitor: { appId: 'settings', section: 'diagnostics' },
  admin: { appId: 'settings', section: 'administration' },
} as const satisfies Partial<Record<AppId, { appId: AppId; section: string }>>

export const APP_GROUPS: Partial<Record<AppId, readonly AppId[]>> = {
  home: ['spotlight', 'stats', 'random'],
  notebook: ['notes', 'journal', 'ideas', 'garden'],
  planner: ['reminders', 'projects', 'routines', 'goals', 'appointments', 'reset'],
  memories: ['memories', 'museum', 'capsules'],
  health: ['wellbeing', 'sleep', 'medications', 'workouts'],
  files: ['files', 'editor', 'viewer', 'properties'],
  settings: ['settings', 'widgets', 'monitor', 'admin'],
}

export const DEFAULT_APP_SECTIONS: Partial<Record<AppId, string>> = {
  home: 'overview',
  notebook: 'notes',
  planner: 'tasks',
  memories: 'moments',
  health: 'wellbeing',
  files: 'browse',
  settings: 'appearance',
}

export function appDestination(id: string): { appId: AppId; section: string } | undefined {
  return Object.hasOwn(APP_DESTINATIONS, id) ? APP_DESTINATIONS[id as keyof typeof APP_DESTINATIONS] : undefined
}

export function canonicalAppId(id: string): string {
  return appDestination(id)?.appId ?? id
}

type LaunchParams = Record<string, string | number | boolean | null | undefined>

/** Keep a child view's section distinct from the containing app's navigation. */
export function resolveAppLaunch(id: string, params: LaunchParams = {}): { appId: string; params: LaunchParams } {
  const destination = appDestination(id)
  if (destination) {
    const { section, ...rest } = params
    return { appId: destination.appId, params: { ...rest, section: destination.section, subSection: section } }
  }
  const defaultSection = DEFAULT_APP_SECTIONS[id as AppId]
  return { appId: id, params: defaultSection ? { section: defaultSection, ...params } : { ...params } }
}

export const APP_IDS = Object.keys(APP_CATALOG) as AppId[]
export const REQUIRED_APPS: readonly AppId[] = ['settings', 'properties']
export const MANAGED_APPS = APP_IDS.filter((id) => id !== 'admin' && !REQUIRED_APPS.includes(id))

export const isAppId = (id: string): id is AppId => Object.hasOwn(APP_CATALOG, id)
export const canManageApp = (id: string): id is AppId => isAppId(id) && MANAGED_APPS.includes(id)
export const canDisableSectionForEveryone = (id: string): id is AppId => canManageApp(id) && !!appDestination(id)

/** Defaults and overrides apply to regular accounts. Server-wide section restrictions apply to everyone. */
export function effectiveDisabledApps(
  role: string,
  defaults: readonly AppId[],
  overrides: AppOverrides,
  disabledForEveryone: readonly AppId[] = [],
): AppId[] {
  return MANAGED_APPS.filter(
    (id) => disabledForEveryone.includes(id) || (role !== 'superuser' && !(overrides[id] ?? !defaults.includes(id))),
  )
}

export function validAppOverrides(value: unknown): value is AppOverrides {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.entries(value).every(([id, enabled]) => canManageApp(id) && typeof enabled === 'boolean')
  )
}

/** Null accounts are local browser mode. Management still requires a superuser. */
export function accountCanUseApp(user: { role: string; disabledApps?: string[] } | null, id: string): boolean {
  if (!isAppId(id)) return false
  if (id === 'admin') return user?.role === 'superuser'
  if (REQUIRED_APPS.includes(id)) return true
  const directlyAllowed = (appId: AppId) => (appId === 'admin' ? false : !user?.disabledApps?.includes(appId))
  if (!directlyAllowed(id)) return false
  const parent = appDestination(id)?.appId
  if (parent && !REQUIRED_APPS.includes(parent) && !directlyAllowed(parent)) return false
  const children = APP_GROUPS[id]
  return !children || children.some(directlyAllowed)
}
