import { FolderKanban } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type ProjectsOptions = { include: 'active' | 'planning' | 'open' }

export const projectsWidget = defineWidget<ProjectsOptions>({
  kind: 'projects',
  name: 'Projects',
  description: 'What you are working on, with task progress',
  icon: FolderKanban,
  category: 'FoxOS',
  defaultSize: { w: 3, h: 3 },
  minSize: { w: 2, h: 2 },
  defaults: { include: 'active' },
  options: [
    {
      key: 'include',
      label: 'Show',
      type: 'select',
      choices: [
        { value: 'active', label: 'Active projects' },
        { value: 'planning', label: 'Planning' },
        { value: 'open', label: 'Everything not finished' },
      ],
    },
  ],
  component: load(() => import('./ProjectsWidget'), 'ProjectsWidget'),
})
