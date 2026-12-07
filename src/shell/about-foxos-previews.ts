import {
  BookHeart,
  Calculator,
  CalendarClock,
  Compass,
  FolderOpen,
  HeartPulse,
  Monitor,
  NotebookPen,
  Settings,
  Smartphone,
  SquareTerminal,
  Tv,
  type LucideIcon,
} from 'lucide-react'
import { APP_CATALOG, type AppId } from '@shared/apps'
import { FoxIcon } from './FoxLogo'

type Preview = {
  id: AppId | 'desktop' | 'phone'
  name: string
  icon: LucideIcon
  alt: string
  summary: string
  details?: string
}

type PreviewGroup = {
  name: string
  tint: string
  previews: readonly Preview[]
}

export const previewGroups: readonly PreviewGroup[] = [
  {
    name: 'Workspace',
    tint: '#ff9d71',
    previews: [
      {
        id: 'desktop',
        name: 'Desktop',
        icon: Monitor,
        alt: 'The FoxOS desktop with shortcuts, a taskbar, a calendar widget, and two open windows.',
        summary:
          'Move, resize, and snap windows side by side. Pin your favorite apps and save window layouts to reopen later.',
        details:
          'Search apps, files, and personal records or capture an idea or task from search. Add widgets for calendars, sticky notes, weather, RSS, and connected services like Proxmox.',
      },
      {
        id: 'phone',
        name: 'Phone',
        icon: Smartphone,
        alt: 'FoxOS on a phone, showing the home screen, a Planner task list, and the app switcher.',
        summary: 'On a phone, use a touch home screen, full-screen apps, and an app switcher.',
        details:
          'Search, create records, and check notifications from the bottom bar. Sign in to the same account to open your saved workspace records.',
      },
      {
        id: 'files',
        name: APP_CATALOG.files.name,
        icon: FolderOpen,
        alt: 'The Files app browsing sample folders and documents.',
        summary: 'Upload, download, and organize files in your FoxOS workspace.',
        details: 'Edit text and code, preview images, inspect file details, and recover deleted items from Trash.',
      },
      {
        id: 'settings',
        name: APP_CATALOG.settings.name,
        icon: Settings,
        alt: 'Appearance settings with wallpaper, theme, and accent choices.',
        summary:
          'Change your wallpaper, theme, taskbar, and widgets. Configure notifications and optional Discord delivery, check diagnostics, and export or import your data.',
        details: 'Manage your account. Superusers can manage users, app access, usage, and server health.',
      },
      {
        id: 'calculator',
        name: APP_CATALOG.calculator.name,
        icon: Calculator,
        alt: 'The Calculator app with a keypad and saved calculation history.',
        summary: 'Do arithmetic with the keypad or your keyboard, then reuse results from your calculation history.',
      },
    ],
  },
  {
    name: 'Daily life',
    tint: '#9bbdf8',
    previews: [
      {
        id: 'home',
        name: APP_CATALOG.home.name,
        icon: Compass,
        alt: 'The Today overview with care items, a recent app row, and projects to continue.',
        summary: 'See upcoming appointments, medication doses, daily goals, routines, and projects in progress.',
        details:
          'Look back at recent activity and personal stats, rediscover a memory, or get a suggestion for what to do next.',
      },
      {
        id: 'planner',
        name: APP_CATALOG.planner.name,
        icon: CalendarClock,
        alt: 'The Planner workspace showing today’s tasks and navigation to appointments, routines, projects, and goals.',
        summary: 'Organize tasks into lists, set recurring reminders, schedule appointments, and check off routines.',
        details:
          'Break projects into tasks and milestones, track personal goals, or start a timed Quick Routine to reset your space.',
      },
      {
        id: 'health',
        name: APP_CATALOG.health.name,
        icon: HeartPulse,
        alt: 'The Health workspace showing a daily mood check-in and a breathing exercise.',
        summary:
          'Track moods and wellbeing trends, use guided breathing and a coping toolkit, manage medication doses and refills, and log workouts and progress.',
      },
    ],
  },
  {
    name: 'Notes & memories',
    tint: '#d8aff6',
    previews: [
      {
        id: 'notebook',
        name: APP_CATALOG.notebook.name,
        icon: NotebookPen,
        alt: 'The Notebook workspace with a journal entry next to its calendar.',
        summary: 'Write Markdown notes, record how you felt in a dated journal, and capture ideas to come back to.',
        details: 'Develop ideas in the Garden, link notes and entries to projects, and export your writing to Files.',
      },
      {
        id: 'memories',
        name: APP_CATALOG.memories.name,
        icon: BookHeart,
        alt: 'The Memories workspace with a gallery of moments saved with photos.',
        summary: 'Save moments with photos, people, and places. Curate collections and rediscover a surprise memory.',
        details: 'Write and seal a letter for your future self to open on a date you choose.',
      },
      {
        id: 'fox',
        name: APP_CATALOG.fox.name,
        icon: FoxIcon,
        alt: 'Fox answering a request for a weekly recap with links to sample records.',
        summary:
          'Ask Fox for a weekly recap, a project summary, an old memory, or help finding something you wrote. Answers link back to your records.',
        details: 'The Fox companion can surface memories and remind you when future letters are ready.',
      },
    ],
  },
  {
    name: 'Media',
    tint: '#a9d9ad',
    previews: [
      {
        id: 'anime',
        name: APP_CATALOG.anime.name,
        icon: Tv,
        alt: 'The Anime app showing upcoming episodes on the airing schedule.',
        summary: 'Discover anime, get recommendations, and follow upcoming episodes for the shows you track.',
        details: 'Connect AniList to sync your watching and planning lists and update episode progress.',
      },
    ],
  },
  {
    name: 'Development',
    tint: '#e8c17e',
    previews: [
      {
        id: 'terminal',
        name: APP_CATALOG.terminal.name,
        icon: SquareTerminal,
        alt: 'The FoxOS Terminal listing workspace folders and reading a sample Markdown file.',
        summary:
          'Navigate the FoxOS filesystem, work with files and text, and launch apps from the built-in command line.',
      },
    ],
  },
]
