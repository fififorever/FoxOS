import { Rss } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type RssOptions = { title: string; feeds: string[]; limit: number; showDates: boolean }

export const rssWidget = defineWidget<RssOptions>({
  kind: 'rss',
  name: 'RSS feeds',
  description: 'The newest posts from RSS and Atom feeds, merged',
  icon: Rss,
  category: 'Info',
  defaultSize: { w: 3, h: 4 },
  minSize: { w: 2, h: 2 },
  needsServer: true,
  defaults: { title: 'News', feeds: [], limit: 20, showDates: true },
  options: [
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'feeds', label: 'Feed URLs', type: 'urls', placeholder: 'https://example.com/feed.xml' },
    { key: 'limit', label: 'Posts to show', type: 'number', min: 1, max: 100 },
    { key: 'showDates', label: 'Show dates', type: 'switch' },
  ],
  component: load(() => import('./RssWidget'), 'RssWidget'),
})
