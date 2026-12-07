import { AppWindow } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type IframeOptions = { url: string }

export const iframeWidget = defineWidget<IframeOptions>({
  kind: 'iframe',
  name: 'Web page',
  description: 'Embed a web page or a service dashboard (if the site allows embedding)',
  icon: AppWindow,
  category: 'Basics',
  defaultSize: { w: 4, h: 3 },
  minSize: { w: 2, h: 2 },
  defaults: { url: '' },
  options: [{ key: 'url', label: 'Page URL', type: 'text', placeholder: 'https://...' }],
  component: load(() => import('./IframeWidget'), 'IframeWidget'),
})
