import { Tv } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type AnimeAiringOptions = { days: number; showRecent: boolean }

export const animeAiringWidget = defineWidget<AnimeAiringOptions>({
  kind: 'anime-airing',
  name: 'Anime airing soon',
  description: 'Countdowns to the next episodes of the anime you track',
  icon: Tv,
  category: 'Media',
  defaultSize: { w: 3, h: 4 },
  minSize: { w: 2, h: 2 },
  defaults: { days: 7, showRecent: true },
  options: [
    { key: 'days', label: 'Look ahead (days)', type: 'number', min: 1, max: 14 },
    { key: 'showRecent', label: 'Show what aired in the last day', type: 'switch' },
  ],
  component: load(() => import('./AiringWidget'), 'AiringWidget'),
})
