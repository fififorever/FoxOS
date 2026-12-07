import type { Reminder, ReminderList } from '@shared/reminders'
import { reminderCompletion } from '@shared/reminders'
import { createRecordStore } from '../personal/recordStore'

export const reminderStore = createRecordStore<Reminder>('reminders', () => ({
  title: '',
  notes: '',
  listId: 'inbox',
  dueDate: null,
  dueTime: null,
  flagged: false,
  completedAt: null,
  repeat: null,
}))
export const reminderListStore = createRecordStore<ReminderList>('reminderlists', () => ({
  name: 'New list',
  color: '#4a7bd6',
}))

export function toggleReminderCompletion(id: string, timezone: string) {
  const reminder = reminderStore.get(id)
  if (!reminder) return
  const { current, next } = reminderCompletion(reminder, timezone, Date.now())
  reminderStore.upsert(current)
  if (next && !reminderStore.get(next.id)) reminderStore.upsert(next)
  // Save completion and successor together instead of leaving separate debounced writes.
  void reminderStore.flush()
}
