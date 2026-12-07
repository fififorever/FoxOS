import { StickyNote } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type NotesOptions = { text: string }

export const notesWidget = defineWidget<NotesOptions>({
  kind: 'notes',
  name: 'Sticky note',
  description: 'A Markdown note on the desktop; double-click to edit',
  icon: StickyNote,
  category: 'Basics',
  defaultSize: { w: 3, h: 3 },
  minSize: { w: 2, h: 1 },
  defaults: { text: '**Hello!** Double-click to edit this note.' },
  options: [{ key: 'text', label: 'Text (Markdown)', type: 'textarea', rows: 8 }],
  component: load(() => import('./NotesWidget'), 'NotesWidget'),
})
