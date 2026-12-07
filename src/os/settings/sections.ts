import { AppWindow, BellRing, Database, Heart, Info, LayoutGrid, Palette, type LucideIcon } from 'lucide-react'

export type SettingsSectionId = 'appearance' | 'desktop' | 'personal' | 'reminders' | 'system' | 'applications' | 'data'

export type SettingsSection = {
  id: SettingsSectionId
  label: string
  icon: LucideIcon
  description: string
  /** Extra words global search should match for this section. */
  keywords: string[]
}

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: 'appearance',
    label: 'Appearance',
    icon: Palette,
    description: 'Wallpaper, theme, accent color, taskbar, transparency and density',
    keywords: [
      'wallpaper',
      'background',
      'theme',
      'dark',
      'light',
      'accent',
      'color',
      'taskbar',
      'transparency',
      'blur',
      'density',
      'motion',
      'animation',
    ],
  },
  {
    id: 'desktop',
    label: 'Desktop',
    icon: LayoutGrid,
    description: 'Desktop icons, icon size, grid snapping and click behavior',
    keywords: ['icons', 'grid', 'snap', 'click', 'double-click', 'arrange'],
  },
  {
    id: 'personal',
    label: 'Personal',
    icon: Heart,
    description: 'The Fox companion and personal notifications',
    keywords: ['fox', 'companion', 'notifications', 'assistant', 'recap', 'capsule', 'reminders'],
  },
  {
    id: 'reminders',
    label: 'Reminders',
    icon: BellRing,
    description: 'Per-app Discord preferences, delivery connections and reminder timezone',
    keywords: [
      'apps',
      'preferences',
      'routine',
      'medication',
      'appointment',
      'goal',
      'check-in',
      'discord',
      'webhook',
      'timezone',
      'weekly summary',
      'batch',
      'notifications',
      'test',
    ],
  },
  {
    id: 'system',
    label: 'System',
    icon: Info,
    description: 'About FoxOS, storage, browser, session and notifications',
    keywords: [
      'about',
      'version',
      'storage',
      'browser',
      'session',
      'notifications',
      'do not disturb',
      'clock',
      'user',
      'name',
    ],
  },
  {
    id: 'applications',
    label: 'Applications',
    icon: AppWindow,
    description: 'Installed apps, default apps and app data',
    keywords: ['apps', 'default', 'open with', 'reset', 'installed', 'pinned'],
  },
  {
    id: 'data',
    label: 'Privacy & Data',
    icon: Database,
    description: 'Export, import, clear data and reset FoxOS',
    keywords: ['export', 'import', 'backup', 'archive', 'reset', 'clear', 'privacy', 'data'],
  },
]
