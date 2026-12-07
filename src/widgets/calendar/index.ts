import { CalendarDays } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type CalendarOptions = { showAppointments: boolean }

export const calendarWidget = defineWidget<CalendarOptions>({
  kind: 'calendar',
  name: 'Calendar',
  description: 'This month, with your upcoming appointments',
  icon: CalendarDays,
  category: 'Info',
  defaultSize: { w: 3, h: 3 },
  minSize: { w: 2, h: 3 },
  maxSize: { w: 5, h: 6 },
  defaults: { showAppointments: true },
  options: [
    {
      key: 'showAppointments',
      label: 'Show appointments',
      hint: 'Marks days and lists the next few under the month',
      type: 'switch',
    },
  ],
  component: load(() => import('./CalendarWidget'), 'CalendarWidget'),
})
