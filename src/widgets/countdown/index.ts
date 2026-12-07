import { Timer } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type CountdownOptions = { label: string; target: string }

export const countdownWidget = defineWidget<CountdownOptions>({
  kind: 'countdown',
  name: 'Countdown',
  description: 'Days, hours and minutes until something happens',
  icon: Timer,
  category: 'Basics',
  defaultSize: { w: 2, h: 2 },
  minSize: { w: 2, h: 1 },
  maxSize: { w: 4, h: 3 },
  defaults: { label: 'New Year', target: `${new Date().getFullYear() + 1}-01-01T00:00` },
  options: [
    { key: 'label', label: 'What are you counting down to?', type: 'text' },
    { key: 'target', label: 'When', type: 'datetime' },
  ],
  component: load(() => import('./CountdownWidget'), 'CountdownWidget'),
})
