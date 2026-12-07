import { create } from 'zustand'
import type { FileCategory } from '../fs/types'
import { kvGet, kvSet } from '../kv'
import { canonicalAppId } from '@shared/apps'

export type ThemeMode = 'dark' | 'light' | 'system'
export type Density = 'compact' | 'comfortable' | 'spacious'
export type IconSize = 'small' | 'medium' | 'large'

export type Settings = {
  // Appearance
  wallpaper: string
  customWallpaper: string | null
  themeMode: ThemeMode
  accent: string
  taskbarStyle: 'floating' | 'docked'
  taskbarAlign: 'center' | 'start'
  /** 0 = opaque surfaces, 100 = maximum glass. */
  transparency: number
  density: Density
  reduceMotion: boolean
  // Desktop
  showDesktopIcons: boolean
  iconSize: IconSize
  snapToGrid: boolean
  openOnSingleClick: boolean
  /** Built-in shortcuts shown on the desktop (see DESKTOP_SHORTCUTS). */
  desktopShortcuts: string[]
  // System
  restoreSession: boolean
  doNotDisturb: boolean
  use24HourClock: boolean
  userName: string
  // Personal
  /** The Fox companion: greetings and gentle notifications. Its desktop presence is the "fox" widget. */
  companionEnabled: boolean
  notifyCapsules: boolean
  notifyOnThisDay: boolean
  notifyQuietProjects: boolean
  notifyIdeaInbox: boolean
  notifyWeeklyRecap: boolean
  /** The user agreed that Fox may send looked-up records to the AI provider. */
  // Applications
  defaultApps: Partial<Record<FileCategory, string>>
  pinnedApps: string[]
}

export const DEFAULT_SETTINGS: Settings = {
  wallpaper: 'ember',
  customWallpaper: null,
  themeMode: 'dark',
  accent: '#ff7a3d',
  taskbarStyle: 'floating',
  taskbarAlign: 'center',
  transparency: 30,
  density: 'comfortable',
  reduceMotion: false,
  showDesktopIcons: true,
  iconSize: 'medium',
  snapToGrid: true,
  openOnSingleClick: false,
  desktopShortcuts: ['app:home', 'app:planner', 'app:notebook', 'path:/Documents', 'path:/Trash', 'app:settings'],
  restoreSession: true,
  doNotDisturb: false,
  use24HourClock: true,
  userName: 'fox',
  companionEnabled: true,
  notifyCapsules: true,
  notifyOnThisDay: true,
  notifyQuietProjects: false,
  notifyIdeaInbox: true,
  notifyWeeklyRecap: true,
  defaultApps: { text: 'editor', image: 'viewer' },
  pinnedApps: ['home', 'planner', 'notebook', 'memories', 'files', 'fox', 'settings'],
}

const KEY = 'settings'

type SettingsState = {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  reset: () => void
  load: () => void
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  update: (patch) => {
    set({ settings: { ...get().settings, ...patch } })
    kvSet(KEY, get().settings)
  },
  reset: () => {
    set({ settings: DEFAULT_SETTINGS })
    kvSet(KEY, DEFAULT_SETTINGS)
  },
  load: () => {
    const settings = { ...DEFAULT_SETTINGS, ...kvGet<Partial<Settings>>(KEY, {}) }
    settings.pinnedApps = [...new Set(settings.pinnedApps.map(canonicalAppId))]
    settings.desktopShortcuts = [
      ...new Set(
        settings.desktopShortcuts.map((key) => (key.startsWith('app:') ? `app:${canonicalAppId(key.slice(4))}` : key)),
      ),
    ]
    set({ settings })
  },
}))

export const getSettings = () => useSettings.getState().settings
