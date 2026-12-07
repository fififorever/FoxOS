import { BookOpen, Plus, Layout, Trash2 } from 'lucide-react'
import { launchApp } from './launch'
import { getApp, isAppAvailable } from './apps/registry'
import { dialogs } from './ui/dialogs'
import { ideaStore } from './personal/stores'
import { reminderStore } from './reminders/store'
import { today } from '@/lib/dates'
import { workspaces, openWorkspace, saveWorkspace, deleteWorkspace } from './windows/workspaces'
import type { SearchResult } from './search/service'

export function commandResults(): SearchResult[] {
  const allowed = (id: string) => {
    const app = getApp(id)
    return app && isAppAvailable(app)
  }
  const capture = async (kind: 'idea' | 'reminder') => {
    const text = (
      await dialogs.prompt(kind === 'idea' ? 'New idea' : 'Remind me', { multiline: kind === 'idea' })
    )?.trim()
    if (!text) return
    if (kind === 'idea') {
      await ideaStore.load()
      const record = ideaStore.create({ body: text })
      launchApp('ideas', { id: record.id })
    } else {
      await reminderStore.load()
      const record = reminderStore.create({ title: text })
      launchApp('reminders', { id: record.id })
    }
  }
  const actions = [
    { id: 'idea', app: 'ideas', title: 'New idea', open: () => void capture('idea') },
    { id: 'reminder', app: 'reminders', title: 'Remind me', open: () => void capture('reminder') },
    {
      id: 'journal',
      app: 'journal',
      title: "Write today's journal entry",
      open: () => launchApp('journal', { date: today(), new: '1' }),
    },
    { id: 'memory', app: 'memories', title: 'New memory', open: () => launchApp('memories', { new: '1' }) },
    {
      id: 'appointment',
      app: 'appointments',
      title: 'New appointment',
      open: () => launchApp('appointments', { new: '1' }),
    },
  ]
    .filter((a) => allowed(a.app))
    .map((a) => ({ ...a, id: `command:${a.id}`, group: 'Commands', icon: Plus }))
  return [
    ...actions,
    {
      id: 'workspace:save',
      title: 'Save desktop workspace',
      group: 'Workspaces',
      icon: Layout,
      open: () => void saveWorkspace(),
    },
    ...workspaces().map((w) => ({
      id: `workspace:${w.name}`,
      title: `Open workspace: ${w.name}`,
      subtitle: `${w.windows.length} windows`,
      group: 'Workspaces',
      icon: BookOpen,
      open: () => openWorkspace(w),
    })),
    {
      id: 'workspace:delete',
      title: 'Delete saved workspace',
      group: 'Workspaces',
      icon: Trash2,
      open: () => void deleteWorkspace(),
    },
  ]
}
