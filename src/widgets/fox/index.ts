import { load } from '../load'
import { FoxIcon } from '@/shell/FoxLogo'
import { defineWidget } from '../types'

export const foxWidget = defineWidget<Record<string, never>>({
  kind: 'fox',
  name: 'Fox companion',
  description: 'The little fox who occasionally says something. Double-click for Spotlight.',
  icon: FoxIcon,
  category: 'FoxOS',
  defaultSize: { w: 1, h: 1 },
  minSize: { w: 1, h: 1 },
  maxSize: { w: 1, h: 1 },
  frameless: true,
  defaults: {},
  options: [],
  component: load(() => import('./FoxWidget'), 'FoxWidget'),
})
