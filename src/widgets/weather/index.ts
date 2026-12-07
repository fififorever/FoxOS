import { CloudSun } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type Place = { name: string; lat: number; lon: number }
export type WeatherOptions = { place: Place | null; unit: 'c' | 'f'; showForecast: boolean }

export const weatherWidget = defineWidget<WeatherOptions>({
  kind: 'weather',
  name: 'Weather',
  description: 'Current weather and a short forecast from Open-Meteo',
  icon: CloudSun,
  category: 'Info',
  defaultSize: { w: 3, h: 2 },
  minSize: { w: 2, h: 1 },
  maxSize: { w: 6, h: 4 },
  defaults: { place: null, unit: 'c', showForecast: true },
  options: [
    { key: 'place', label: 'Location', type: 'location' },
    {
      key: 'unit',
      label: 'Units',
      type: 'select',
      choices: [
        { value: 'c', label: 'Celsius' },
        { value: 'f', label: 'Fahrenheit' },
      ],
    },
    { key: 'showForecast', label: 'Show the forecast', hint: 'When the widget is big enough', type: 'switch' },
  ],
  component: load(() => import('./WeatherWidget'), 'WeatherWidget'),
})
