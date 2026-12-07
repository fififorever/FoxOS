import { HeartPulse } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export const careTodayWidget = defineWidget<Record<string, never>>({
  kind: 'care-today',
  name: 'Today (care)',
  description: "Doses due with quick Take/Skip, appointments this week and today's goals",
  icon: HeartPulse,
  category: 'FoxOS',
  defaultSize: { w: 4, h: 3 },
  minSize: { w: 3, h: 2 },
  defaults: {},
  options: [],
  component: load(() => import('./CareTodayWidget'), 'CareTodayWidget'),
})
