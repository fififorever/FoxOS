import { Clock } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type ClockOptions = { label: string; timezone: string; showSeconds: boolean; showDate: boolean }

export const clockWidget = defineWidget<ClockOptions>({
  kind: 'clock',
  name: 'Clock',
  description: 'The time here or anywhere else, with the date',
  icon: Clock,
  category: 'Basics',
  defaultSize: { w: 3, h: 2 },
  minSize: { w: 2, h: 1 },
  maxSize: { w: 6, h: 4 },
  defaults: { label: '', timezone: '', showSeconds: false, showDate: true },
  options: [
    { key: 'label', label: 'Label', type: 'text', placeholder: 'e.g. Tokyo' },
    { key: 'timezone', label: 'Time zone', type: 'timezone' },
    { key: 'showSeconds', label: 'Show seconds', type: 'switch' },
    { key: 'showDate', label: 'Show the date', type: 'switch' },
  ],
  component: load(() => import('./ClockWidget'), 'ClockWidget'),
})
