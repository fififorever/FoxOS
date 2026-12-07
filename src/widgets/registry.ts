import { animeAiringWidget } from './anime-airing'
import { animeWatchingWidget } from './anime-watching'
import { bookmarksWidget } from './bookmarks'
import { calendarWidget } from './calendar'
import { careTodayWidget } from './care-today'
import { clockWidget } from './clock'
import { commitsWidget } from './commits'
import { countdownWidget } from './countdown'
import { foxWidget } from './fox'
import { iframeWidget } from './iframe'
import { notesWidget } from './notes'
import { projectsWidget } from './projects'
import { proxmoxGuestsWidget } from './proxmox-guests'
import { rssWidget } from './rss'
import { statusWidget } from './status'
import { systemHealthWidget } from './system-health'
import type { AnyWidgetDefinition, WidgetCategory } from './types'
import { weatherWidget } from './weather'
import { canUseApp } from '@/os/auth'

/** Every widget kind. The desktop and the Widgets app discover widgets only through this list. */
export const WIDGETS: AnyWidgetDefinition[] = [
  clockWidget,
  notesWidget,
  countdownWidget,
  bookmarksWidget,
  iframeWidget,
  weatherWidget,
  rssWidget,
  statusWidget,
  calendarWidget,
  animeAiringWidget,
  animeWatchingWidget,
  foxWidget,
  careTodayWidget,
  commitsWidget,
  projectsWidget,
  systemHealthWidget,
  proxmoxGuestsWidget,
]

export const WIDGET_CATEGORIES: WidgetCategory[] = ['Basics', 'Info', 'Media', 'FoxOS', 'Homelab']

const byKind = new Map(WIDGETS.map((w) => [w.kind, w]))
const WIDGET_APP: Record<string, string> = {
  'anime-airing': 'anime',
  'anime-watching': 'anime',
  projects: 'projects',
  commits: 'developer',
  notes: 'notes',
  fox: 'fox',
}
export const isWidgetAvailable = (widget: AnyWidgetDefinition) => {
  const appId = widget.appId ?? WIDGET_APP[widget.kind]
  return canUseApp('widgets') && (!appId || canUseApp(appId))
}
export const getWidget = (kind: string) => {
  const widget = byKind.get(kind)
  return widget && isWidgetAvailable(widget) ? widget : undefined
}
