import { useEffect, useState, type FormEvent } from 'react'
import {
  Bell,
  CalendarDays,
  CalendarClock,
  Check,
  CheckCheck,
  Flag,
  Inbox,
  List,
  Pencil,
  Plus,
  Repeat2,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import type { Reminder, ReminderList, ReminderView, ReminderRepeat } from '@shared/reminders'
import { reminderInView, reminderRepeatLabel, validReminderDate } from '@shared/reminders'
import type { AppProps } from '@/os/apps/types'
import { careToday, useCareSettings } from '@/os/care/services'
import { useLoaded, useRecords } from '@/os/personal/recordStore'
import { reminderListStore, reminderStore, toggleReminderCompletion } from '@/os/reminders/store'
import { dialogs } from '@/os/ui/dialogs'
import { launchApp } from '@/os/launch'
import { storage } from '@/os/storage'
import { useWindowTitle } from '@/os/windows/context'
import { Button, IconButton, Select, TextInput } from '@/shell/ui/controls'
import { cn } from '@/lib/format'

const COLORS = ['#4a7bd6', '#3fa37a', '#e8913a', '#d95b70', '#9b72cf', '#7c8799']
const VIEWS = [
  { id: 'today', name: 'Today', icon: CalendarDays, color: '#4a7bd6' },
  { id: 'scheduled', name: 'Scheduled', icon: CalendarClock, color: '#d95b70' },
  { id: 'all', name: 'All', icon: Inbox, color: '#7c8799' },
  { id: 'flagged', name: 'Flagged', icon: Flag, color: '#e8913a' },
] as const
const INBOX = { id: 'inbox', name: 'Inbox', color: COLORS[0] }
type Selection = ReminderView | `list:${string}`
type Draft = Pick<Reminder, 'title' | 'notes' | 'dueDate' | 'dueTime' | 'listId' | 'flagged' | 'repeat'>

function dueLabel(reminder: Reminder) {
  if (!reminder.dueDate) return ''
  const date = new Date(`${reminder.dueDate}T12:00:00Z`)
  const label = Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(
        date,
      )
    : reminder.dueDate
  return `${label}${reminder.dueTime ? ` · ${reminder.dueTime}` : ''}`
}

export function RemindersApp({ params }: AppProps) {
  const reminders = useRecords(reminderStore)
  const customLists = useRecords(reminderListStore)
  const loaded = useLoaded(reminderStore)
  const listsLoaded = useLoaded(reminderListStore)
  const settings = useCareSettings((s) => s.settings)
  const [selection, setSelection] = useState<Selection>('today')
  const [search, setSearch] = useState('')
  const [quickTitle, setQuickTitle] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showCompleted, setShowCompleted] = useState(false)
  const [now, setNow] = useState(Date.now())
  const today = careToday(now)
  const lists = [INBOX, ...[...customLists].sort((a, b) => a.created - b.created)]
  const listId = selection.startsWith('list:') ? selection.slice(5) : null
  const selectedList = lists.find((l) => l.id === listId)
  const title =
    selectedList?.name ??
    (selection === 'completed' ? 'Completed' : VIEWS.find((v) => v.id === selection)?.name || 'All')
  const color = selectedList?.color ?? VIEWS.find((v) => v.id === selection)?.color ?? COLORS[0]
  const editing = reminders.find((r) => r.id === editingId)
  useWindowTitle(`${title} · Tasks`)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    const onFocus = () => {
      void reminderStore.refresh()
      void reminderListStore.refresh()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  useEffect(() => {
    if (typeof params.id !== 'string' || !loaded) return
    const reminder = reminderStore.get(params.id)
    if (reminder) {
      setSelection(reminder.completedAt === null ? 'all' : 'completed')
      setEditingId(reminder.id)
    }
  }, [params.id, loaded])
  useEffect(() => {
    if (listsLoaded && listId && !lists.some((l) => l.id === listId)) setSelection('all')
  }, [listsLoaded, listId, customLists])

  const choose = (value: Selection) => {
    setSelection(value)
    setSearch('')
    setEditingId(null)
    setShowCompleted(false)
  }
  const belongs = (r: Reminder) => (listId ? r.listId === listId : reminderInView(r, selection as ReminderView, today))
  const complete = reminders.filter(
    (r) =>
      r.completedAt !== null &&
      (listId
        ? r.listId === listId
        : selection === 'all' ||
          selection === 'completed' ||
          reminderInView({ ...r, completedAt: null }, selection as ReminderView, today)),
  )
  const visible = reminders
    .filter(
      (r) =>
        (belongs(r) || (showCompleted && complete.some((c) => c.id === r.id))) &&
        `${r.title} ${r.notes}`.toLowerCase().includes(search.toLowerCase()) &&
        (listId ? showCompleted || r.completedAt === null : true),
    )
    .sort(
      (a, b) =>
        Number(a.completedAt !== null) - Number(b.completedAt !== null) ||
        (selection === 'completed'
          ? (b.completedAt || 0) - (a.completedAt || 0)
          : (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
            (a.dueTime || '09:00').localeCompare(b.dueTime || '09:00') ||
            a.created - b.created),
    )

  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!quickTitle.trim() || !loaded || !listsLoaded) return
    reminderStore.create({
      title: quickTitle.trim(),
      listId: listId || 'inbox',
      dueDate: selection === 'today' || selection === 'scheduled' ? today : null,
      flagged: selection === 'flagged',
    })
    setQuickTitle('')
  }
  const addList = async () => {
    const name = await dialogs.prompt('New list', { message: 'Give your list a name.', confirmLabel: 'Create' })
    if (!name?.trim()) return
    const list = reminderListStore.create({ name: name.trim(), color: COLORS[customLists.length % COLORS.length] })
    choose(`list:${list.id}`)
  }
  const renameList = async () => {
    if (!selectedList || selectedList.id === 'inbox') return
    const name = await dialogs.prompt('Rename list', { defaultValue: selectedList.name, confirmLabel: 'Rename' })
    if (name?.trim()) reminderListStore.update(selectedList.id, { name: name.trim() })
  }
  const deleteList = async () => {
    if (!selectedList || selectedList.id === 'inbox') return
    if (
      !(await dialogs.confirm(`Delete “${selectedList.name}”?`, {
        message: 'Its reminders will move to the default Reminders list.',
        confirmLabel: 'Delete list',
        danger: true,
      }))
    )
      return
    for (const reminder of reminders.filter((r) => r.listId === selectedList.id))
      reminderStore.update(reminder.id, { listId: 'inbox' })
    await reminderStore.flush()
    reminderListStore.remove(selectedList.id)
    choose('list:inbox')
  }
  const removeReminder = async (reminder: Reminder) => {
    if (!(await dialogs.confirm(`Delete “${reminder.title}”?`, { confirmLabel: 'Delete', danger: true }))) return
    reminderStore.remove(reminder.id)
    setEditingId(null)
  }

  return (
    <div className="flex h-full min-h-0 @max-2xl/app:flex-col">
      <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-hover/40 @max-2xl/app:hidden">
        <div className="p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Bell size={17} className="text-accent" />
            Tasks
          </h2>
          <label className="mt-3 flex items-center gap-2 rounded-lg bg-input px-2.5 ring-1 ring-line focus-within:ring-accent">
            <Search size={13} className="text-faint" />
            <input
              aria-label="Search this view"
              placeholder="Search this view"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 w-full min-w-0 bg-transparent text-xs outline-none"
            />
          </label>
        </div>
        <nav aria-label="Reminder lists" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <div className="grid grid-cols-2 gap-2">
            {VIEWS.map((view) => (
              <button
                key={view.id}
                type="button"
                aria-current={selection === view.id ? 'page' : undefined}
                onClick={() => choose(view.id)}
                className={cn(
                  'rounded-xl border p-2.5 text-left transition',
                  selection === view.id ? 'border-accent/40 bg-accent/15' : 'border-line bg-input hover:bg-hover',
                )}
              >
                <span className="flex items-center justify-between">
                  <span className="rounded-full p-1.5 text-white" style={{ background: view.color }}>
                    <view.icon size={15} />
                  </span>
                  <span className="text-xl font-semibold">
                    {reminders.filter((r) => reminderInView(r, view.id, today)).length}
                  </span>
                </span>
                <span className="mt-2 block text-xs font-medium text-muted">{view.name}</span>
              </button>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between">
            <h2 className="px-2 text-xs font-semibold text-faint">My Lists</h2>
            <IconButton aria-label="Add list" disabled={!listsLoaded} onClick={() => void addList()}>
              <Plus size={14} />
            </IconButton>
          </div>
          <div className="mt-1 space-y-1">
            {lists.map((list) => (
              <button
                key={list.id}
                type="button"
                aria-current={listId === list.id ? 'page' : undefined}
                onClick={() => choose(`list:${list.id}`)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-hover',
                  listId === list.id && 'bg-accent/10',
                )}
              >
                <List size={16} style={{ color: list.color }} />
                <span className="min-w-0 flex-1 truncate">{list.name}</span>
                <span className="text-xs text-faint">
                  {reminders.filter((r) => r.listId === list.id && r.completedAt === null).length}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => choose('completed')}
            className={cn(
              'mt-4 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs text-muted hover:bg-hover',
              selection === 'completed' && 'bg-accent/10',
            )}
          >
            <CheckCheck size={15} />
            Completed<span className="ml-auto">{reminders.filter((r) => r.completedAt !== null).length}</span>
          </button>
        </nav>
        <button
          type="button"
          className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-3 text-xs text-muted hover:bg-hover"
          onClick={() => launchApp('settings', { section: 'reminders' })}
        >
          <Settings2 size={14} />
          Notification preferences
        </button>
      </aside>
      <div className="hidden shrink-0 space-y-2 border-b border-line bg-hover/30 px-4 py-3 @max-2xl/app:block">
        <div className="flex items-center gap-2">
          <Select
            aria-label="Task view"
            value={selection}
            onChange={(event) => choose(event.target.value as Selection)}
            className="flex-1"
          >
            <optgroup label="Views">
              {VIEWS.map((view) => (
                <option key={view.id} value={view.id}>
                  {view.name}
                </option>
              ))}
              <option value="completed">Completed</option>
            </optgroup>
            <optgroup label="My lists">
              {lists.map((list) => (
                <option key={list.id} value={`list:${list.id}`}>
                  {list.name}
                </option>
              ))}
            </optgroup>
          </Select>
          <IconButton aria-label="Add list" disabled={!listsLoaded} onClick={() => void addList()}>
            <Plus size={17} />
          </IconButton>
          <IconButton
            aria-label="Notification preferences"
            onClick={() => launchApp('settings', { section: 'reminders' })}
          >
            <Settings2 size={17} />
          </IconButton>
        </div>
        <label className="flex items-center gap-2 rounded-lg bg-input px-3 ring-1 ring-line">
          <Search size={15} className="text-faint" />
          <input
            aria-label="Search tasks"
            placeholder="Search tasks"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
      </div>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl p-6 @max-2xl/app:p-4">
          <header className="flex items-start justify-between gap-3">
            <div>
              <h2 className="break-words text-2xl font-semibold" style={{ color }}>
                {title}
              </h2>
              <p className="mt-1 text-xs text-muted">
                {selection === 'completed'
                  ? `${visible.length} completed`
                  : `${visible.filter((r) => r.completedAt === null).length} tasks`}
                {selection === 'today' ? ' · Includes overdue' : ''}
              </p>
            </div>
            {selectedList && selectedList.id !== 'inbox' && (
              <div className="flex">
                <IconButton aria-label="Rename list" onClick={() => void renameList()}>
                  <Pencil size={14} />
                </IconButton>
                <IconButton aria-label="Delete list" onClick={() => void deleteList()}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
            )}
          </header>
          {selectedList && selectedList.id !== 'inbox' && (
            <div className="mt-3 flex gap-2" role="group" aria-label="List color">
              {COLORS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={`List color ${value}`}
                  aria-pressed={selectedList.color === value}
                  className="flex h-5 w-5 items-center justify-center rounded-full text-white"
                  style={{ background: value }}
                  onClick={() => reminderListStore.update(selectedList.id, { color: value })}
                >
                  {selectedList.color === value && <Check size={12} />}
                </button>
              ))}
            </div>
          )}
          {selection !== 'completed' && (
            <form onSubmit={add} className="mt-5 flex items-center gap-2 rounded-xl border border-line bg-hover/30 p-2">
              <Plus size={18} className="ml-1 shrink-0 text-accent" />
              <input
                aria-label="New task"
                placeholder="Add a task…"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
              <Button variant="primary" type="submit" disabled={!quickTitle.trim() || !loaded || !listsLoaded}>
                Add
              </Button>
            </form>
          )}
          {editing && (
            <ReminderEditor
              key={editing.id}
              reminder={editing}
              lists={lists}
              onClose={() => setEditingId(null)}
              onDelete={() => void removeReminder(editing)}
            />
          )}
          {selection !== 'completed' && complete.length > 0 && (
            <div className="mt-4 flex items-center gap-2 text-xs text-faint">
              <span>{complete.length} completed</span>
              <button
                type="button"
                onClick={() => setShowCompleted(!showCompleted)}
                className="text-accent hover:underline"
              >
                {showCompleted ? 'Hide' : 'Show'}
              </button>
            </div>
          )}
          <div className="mt-4 divide-y divide-line">
            {visible.map((reminder) => (
              <div
                key={reminder.id}
                className={cn('group flex items-start gap-3 py-4', reminder.completedAt !== null && 'opacity-60')}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={reminder.completedAt !== null}
                  aria-label={`Complete ${reminder.title}`}
                  onClick={() => toggleReminderCompletion(reminder.id, settings.timezone)}
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition focus-visible:outline-2 focus-visible:outline-accent',
                    reminder.completedAt !== null
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-line-strong hover:border-accent',
                  )}
                >
                  {reminder.completedAt !== null && <Check size={12} />}
                </button>
                <button type="button" onClick={() => setEditingId(reminder.id)} className="min-w-0 flex-1 text-left">
                  <span className={cn('block break-words text-sm', reminder.completedAt !== null && 'line-through')}>
                    {reminder.title}
                  </span>
                  {reminder.notes && (
                    <span className="mt-1 line-clamp-2 block break-words text-xs text-faint">{reminder.notes}</span>
                  )}
                  <span className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs">
                    <span className="text-faint">
                      {lists.find((l) => l.id === reminder.listId)?.name || 'Reminders'}
                    </span>
                    {reminder.dueDate && (
                      <span
                        className={
                          reminder.completedAt === null && reminder.dueDate < today ? 'text-red-400' : 'text-accent'
                        }
                      >
                        {dueLabel(reminder)}
                        {reminder.dueDate < today && reminder.completedAt === null && ' · Overdue'}
                      </span>
                    )}
                    {reminder.repeat && (
                      <span className="flex items-center gap-1 text-muted">
                        <Repeat2 size={12} />
                        {reminderRepeatLabel(reminder.repeat)}
                      </span>
                    )}
                  </span>
                </button>
                <IconButton
                  aria-label={`${reminder.flagged ? 'Unflag' : 'Flag'} ${reminder.title}`}
                  active={reminder.flagged}
                  onClick={() => reminderStore.update(reminder.id, { flagged: !reminder.flagged })}
                >
                  <Flag size={15} className={reminder.flagged ? 'fill-amber-500 text-amber-500' : ''} />
                </IconButton>
                <IconButton aria-label={`Edit ${reminder.title}`} onClick={() => setEditingId(reminder.id)}>
                  <Pencil size={14} />
                </IconButton>
              </div>
            ))}
          </div>
          {!visible.length && !editing && (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <span className="rounded-2xl bg-hover p-4 text-faint">
                {selection === 'completed' ? <CheckCheck size={28} /> : <Bell size={28} />}
              </span>
              <h3 className="mt-2 text-sm font-medium">
                {!loaded
                  ? 'Loading reminders…'
                  : search
                    ? 'No matching reminders'
                    : selection === 'today'
                      ? 'You’re all caught up'
                      : selection === 'completed'
                        ? 'Nothing completed yet'
                        : 'A little space for what’s next'}
              </h3>
              <p className="max-w-xs text-xs leading-relaxed text-faint">
                {selection === 'completed'
                  ? 'Completed reminders stay here. Tap their circle to restore them.'
                  : 'Add a reminder above. Open it to add notes, a due date, or a time.'}
              </p>
            </div>
          )}
          <p className="mt-6 border-t border-line pt-3 text-xs leading-relaxed text-faint">
            {settings.timezone} · Date-only reminders notify at 9:00 AM.{' '}
            {storage().backend === 'mariadb'
              ? 'Discord follows your Reminders app preferences.'
              : 'Keep FoxOS open for local reminders. Discord requires server storage.'}
          </p>
        </div>
      </main>
    </div>
  )
}

function ReminderEditor({
  reminder,
  lists,
  onClose,
  onDelete,
}: {
  reminder: Reminder
  lists: Pick<ReminderList, 'id' | 'name' | 'color'>[]
  onClose: () => void
  onDelete: () => void
}) {
  const [draft, setDraft] = useState<Draft>({
    title: reminder.title,
    notes: reminder.notes,
    listId: reminder.listId,
    dueDate: reminder.dueDate,
    dueTime: reminder.dueTime,
    flagged: reminder.flagged,
    repeat: reminder.repeat || null,
  })
  const [error, setError] = useState('')
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) {
      setError('Give your reminder a title.')
      return
    }
    if (draft.dueDate && !validReminderDate(draft.dueDate)) {
      setError('Choose a valid date.')
      return
    }
    if (
      draft.repeat &&
      (!draft.dueDate ||
        !Number.isInteger(draft.repeat.interval) ||
        draft.repeat.interval < 1 ||
        draft.repeat.interval > 365)
    ) {
      setError('Repeating reminders need a date and an interval from 1 to 365.')
      return
    }
    const repeat =
      draft.repeat && draft.dueDate
        ? { ...draft.repeat, anchorDate: draft.dueDate !== reminder.dueDate ? draft.dueDate : draft.repeat.anchorDate }
        : null
    reminderStore.update(reminder.id, {
      ...draft,
      repeat,
      title: draft.title.trim(),
      dueTime: draft.dueDate ? draft.dueTime : null,
      listId: lists.some((l) => l.id === draft.listId) ? draft.listId : 'inbox',
    })
    onClose()
  }
  return (
    <form
      onSubmit={save}
      className="mt-5 space-y-4 rounded-2xl border border-accent/30 bg-accent/5 p-4"
      aria-label="Reminder details"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Reminder details</h3>
        <IconButton aria-label="Close details" onClick={onClose}>
          <X size={15} />
        </IconButton>
      </div>
      <label className="block space-y-1 text-xs text-muted">
        <span>Title</span>
        <TextInput
          autoFocus
          required
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
      </label>
      <label className="block space-y-1 text-xs text-muted">
        <span>Notes</span>
        <textarea
          value={draft.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          rows={3}
          placeholder="Anything else to remember"
          className="w-full resize-y rounded-lg bg-input p-2 text-sm text-fg ring-1 ring-line outline-none focus:ring-accent"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-xs text-muted">
          <span className="block">Date</span>
          <TextInput
            type="date"
            value={draft.dueDate || ''}
            onChange={(e) =>
              setDraft({
                ...draft,
                dueDate: e.target.value || null,
                dueTime: e.target.value ? draft.dueTime : null,
                repeat: e.target.value ? draft.repeat : null,
              })
            }
          />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span className="block">Time (optional)</span>
          <TextInput
            type="time"
            disabled={!draft.dueDate}
            value={draft.dueTime || ''}
            onChange={(e) => setDraft({ ...draft, dueTime: e.target.value || null })}
          />
        </label>
      </div>
      <div className="space-y-2 rounded-xl border border-line p-3">
        <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="flex items-center gap-2">
            <Repeat2 size={14} />
            Repeat
          </span>
          <Select
            aria-label="Repeat schedule"
            disabled={!draft.dueDate}
            value={draft.repeat?.frequency || 'none'}
            onChange={(e) =>
              setDraft({
                ...draft,
                repeat:
                  e.target.value === 'none'
                    ? null
                    : {
                        frequency: e.target.value as ReminderRepeat['frequency'],
                        interval: 1,
                        anchorDate: draft.dueDate!,
                      },
              })
            }
          >
            <option value="none">Never</option>
            <option value="daily">Daily</option>
            <option value="weekdays">Weekdays (Mon-Fri)</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </Select>
        </label>
        {draft.repeat && draft.repeat.frequency !== 'weekdays' && (
          <label className="flex items-center gap-2 text-xs text-muted">
            Every
            <TextInput
              aria-label="Repeat interval"
              type="number"
              min={1}
              max={365}
              required
              className="w-20"
              value={draft.repeat.interval}
              onChange={(e) => setDraft({ ...draft, repeat: { ...draft.repeat!, interval: Number(e.target.value) } })}
            />
            {{ daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)', yearly: 'year(s)' }[draft.repeat.frequency]}
          </label>
        )}
        <p className="text-xs leading-relaxed text-faint">
          {!draft.dueDate
            ? 'Choose a date to enable repeating reminders.'
            : draft.repeat
              ? 'Completing this reminder saves it in Completed and creates the next scheduled occurrence. Missed dates are skipped.'
              : 'This reminder happens once.'}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs text-muted">
          List
          <Select value={draft.listId} onChange={(e) => setDraft({ ...draft, listId: e.target.value })}>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={draft.flagged}
            onChange={(e) => setDraft({ ...draft, flagged: e.target.checked })}
            className="accent-accent"
          />
          <Flag size={13} />
          Flagged
        </label>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={onDelete}>
          <Trash2 size={13} />
          Delete
        </Button>
        <div className="flex gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">
            <Check size={13} />
            Save
          </Button>
        </div>
      </div>
    </form>
  )
}
