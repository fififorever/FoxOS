import { Activity } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'
import type { BookmarkLink } from '../bookmarks'

export type StatusOptions = { title: string; services: BookmarkLink[] }

export const statusWidget = defineWidget<StatusOptions>({
  kind: 'status',
  name: 'Service status',
  description: 'Up or down, and how fast, for a list of websites and services',
  icon: Activity,
  category: 'Info',
  defaultSize: { w: 3, h: 3 },
  minSize: { w: 2, h: 1 },
  needsServer: true,
  defaults: { title: 'Services', services: [] },
  options: [
    { key: 'title', label: 'Title', type: 'text' },
    {
      key: 'services',
      label: 'Services',
      hint: 'Checked every minute. Any answer below 500 counts as up.',
      type: 'links',
      urlPlaceholder: 'https://...',
    },
  ],
  component: load(() => import('./StatusWidget'), 'StatusWidget'),
})
