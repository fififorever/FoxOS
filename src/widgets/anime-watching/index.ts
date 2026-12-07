import { MonitorPlay } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type AnimeWatchingOptions = { onlyBehind: boolean }

export const animeWatchingWidget = defineWidget<AnimeWatchingOptions>({
  kind: 'anime-watching',
  name: 'AniList watching',
  description: 'Your AniList Watching list with episode progress and a +1 button',
  icon: MonitorPlay,
  category: 'Media',
  defaultSize: { w: 3, h: 4 },
  minSize: { w: 2, h: 2 },
  needsServer: true,
  defaults: { onlyBehind: false },
  options: [{ key: 'onlyBehind', label: 'Only shows with unwatched episodes', type: 'switch' }],
  component: load(() => import('./WatchingWidget'), 'WatchingWidget'),
})
