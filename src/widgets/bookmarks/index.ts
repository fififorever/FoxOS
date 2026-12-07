import { Bookmark } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type BookmarkLink = { label: string; url: string }
export type BookmarksOptions = { title: string; links: BookmarkLink[]; layout: 'list' | 'grid' }

export const bookmarksWidget = defineWidget<BookmarksOptions>({
  kind: 'bookmarks',
  name: 'Bookmarks',
  description: 'Links to websites, services and FoxOS apps',
  icon: Bookmark,
  category: 'Basics',
  defaultSize: { w: 3, h: 3 },
  minSize: { w: 1, h: 1 },
  defaults: {
    title: 'Bookmarks',
    links: [{ label: 'Files', url: 'app:files' }],
    layout: 'list',
  },
  options: [
    { key: 'title', label: 'Title', type: 'text' },
    {
      key: 'layout',
      label: 'Layout',
      type: 'select',
      choices: [
        { value: 'list', label: 'List' },
        { value: 'grid', label: 'Tiles' },
      ],
    },
    {
      key: 'links',
      label: 'Links',
      hint: 'Use app:<id> (e.g. app:notes) to open a FoxOS app.',
      type: 'links',
      urlPlaceholder: 'https://... or app:notes',
    },
  ],
  component: load(() => import('./BookmarksWidget'), 'BookmarksWidget'),
})
