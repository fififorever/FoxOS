import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Bell, ChevronDown, ChevronRight, Plus, Target } from 'lucide-react'
import { formatGoalAmount, targetForDay } from '@shared/care/goals'
import type { Goal } from '@shared/care/models'
import type { AppProps } from '@/os/apps/types'
import { careToday, deleteGoal, updateGoal } from '@/os/care/services'
import { goalEntryStore, goalStore } from '@/os/care/stores'
import { launchApp } from '@/os/launch'
import { useRecords } from '@/os/personal/recordStore'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { Button, EmptyState, IconButton, Segmented } from '@/shell/ui/controls'
import { GoalEditor } from './GoalEditor'
import { bySortOrder, goalHistory, type GoalHistoryDay } from './goalUtils'
import { TodayView } from './TodayView'

type View = { kind: 'today' } | { kind: 'all' } | { kind: 'edit'; id: string | null }

/** Row of met / short / not-tracked dots for a goal's recent days, oldest first. */
function HistoryStrip({ history }: { history: GoalHistoryDay[] }) {
  return (
    <div
      className="flex gap-1"
      aria-label={`Met ${history.filter((d) => d.met).length} of the last ${history.length} days`}
    >
      {history.map((day) => (
        <span
          key={day.day}
          title={day.day}
          className={cn(
            'h-3 flex-1 rounded-sm',
            day.target === null
              ? 'bg-hover'
              : day.met
                ? 'bg-emerald-500'
                : day.progress > 0
                  ? 'bg-amber-400/70'
                  : 'bg-line-strong',
          )}
        />
      ))}
    </div>
  )
}

export function GoalsApp({ windowId, params }: AppProps) {
  const goals = useRecords(goalStore)
  const entries = useRecords(goalEntryStore)
  const loaded = goalStore((s) => s.loaded)
  const [view, setView] = useState<View>({ kind: 'today' })
  const [showArchived, setShowArchived] = useState(false)

  // { id } opens that goal (from search, links, Spotlight).
  useEffect(() => {
    if (typeof params.id !== 'string') return
    setView({ kind: 'edit', id: params.id })
    useWindows.getState().updateParams(windowId, { id: undefined })
  }, [params.id, windowId])

  const sorted = useMemo(() => [...goals].sort(bySortOrder), [goals])
  const active = sorted.filter((g) => g.isActive)
  const archived = sorted.filter((g) => !g.isActive)
  const categories = useMemo(() => [...new Set(goals.map((g) => g.category).filter(Boolean))].sort(), [goals])
  const editing = view.kind === 'edit' && view.id ? goals.find((g) => g.id === view.id) : undefined

  useWindowTitle(view.kind === 'edit' ? (editing ? `${editing.name} · Goals` : 'New goal · Goals') : 'Goals')

  const move = (goal: Goal, direction: -1 | 1) => {
    const list = active
    const index = list.indexOf(goal)
    const other = list[index + direction]
    if (!other) return
    // Normalize to distinct orders, then swap the pair.
    list.forEach((g, i) => g.sortOrder !== i && updateGoal(g.id, { sortOrder: i }))
    updateGoal(goal.id, { sortOrder: index + direction })
    updateGoal(other.id, { sortOrder: index })
  }

  const menu = (goal: Goal) =>
    contextMenuHandler(() => [
      { label: 'Edit', action: () => setView({ kind: 'edit', id: goal.id }) },
      { label: goal.isActive ? 'Archive' : 'Restore', action: () => updateGoal(goal.id, { isActive: !goal.isActive }) },
      separator,
      {
        label: 'Delete',
        danger: true,
        action: async () => {
          const ok = await dialogs.confirm(`Delete "${goal.name}" and all of its history?`, {
            message: 'Archiving keeps the history instead.',
            confirmLabel: 'Delete',
            danger: true,
          })
          if (ok) deleteGoal(goal.id)
        },
      },
    ])

  const row = (goal: Goal, reorder: boolean) => {
    const target = targetForDay(goal.targets, careToday())
    return (
      <div
        key={goal.id}
        onContextMenu={menu(goal)}
        className="group space-y-2 rounded-xl border border-line bg-hover/40 p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setView({ kind: 'edit', id: goal.id })} className="min-w-0 text-left">
            <div className="truncate text-[0.9rem] font-semibold hover:text-accent">{goal.name}</div>
            <div className="text-[0.78rem] text-faint">
              {target !== null ? `${formatGoalAmount(target, goal)} a day` : 'No target'}
              {goal.reminderTimes.length > 0 ? ` · ${goal.reminderTimes.join(', ')}` : ' · no reminders'}
            </div>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            {goal.category && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[0.7rem] font-medium text-accent">
                {goal.category}
              </span>
            )}
            {reorder && (
              <span className="flex opacity-0 transition group-hover:opacity-100">
                <IconButton aria-label="Move up" onClick={() => move(goal, -1)}>
                  <ArrowUp size={13} />
                </IconButton>
                <IconButton aria-label="Move down" onClick={() => move(goal, 1)}>
                  <ArrowDown size={13} />
                </IconButton>
              </span>
            )}
          </div>
        </div>
        {goal.isActive && <HistoryStrip history={goalHistory(goal, entries, 14)} />}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <Segmented
          value={view.kind === 'all' ? 'all' : 'today'}
          onChange={(v) => setView({ kind: v })}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'all', label: 'All goals' },
          ]}
        />
        <div className="flex-1" />
        <Button variant="ghost" onClick={() => launchApp('workouts')}>
          Workouts
        </Button>
        <Button
          variant="ghost"
          title="Reminders arrive on the FoxOS desktop, and by Discord when set up"
          onClick={() => launchApp('settings', { section: 'reminders' })}
        >
          <Bell size={13} /> Reminder settings
        </Button>
        <Button variant="primary" onClick={() => setView({ kind: 'edit', id: null })}>
          <Plus size={14} /> New goal
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {!loaded ? null : view.kind === 'edit' ? (
          view.id && !editing ? (
            <EmptyState
              icon={<Target size={28} />}
              title="This goal no longer exists"
              action={{ label: 'Back to goals', onClick: () => setView({ kind: 'all' }) }}
            />
          ) : (
            <GoalEditor
              key={view.id ?? 'new'}
              goal={editing}
              currentTarget={editing ? targetForDay(editing.targets, careToday()) : null}
              categories={categories}
              entries={entries}
              onDone={() => setView({ kind: view.id ? 'all' : 'today' })}
            />
          )
        ) : view.kind === 'today' ? (
          <div className="mx-auto max-w-2xl">
            <TodayView
              goals={sorted}
              entries={entries}
              onCreate={() => setView({ kind: 'edit', id: null })}
              onOpen={(id) => setView({ kind: 'edit', id })}
            />
            {active.length > 0 && (
              <p className="mt-6 text-center text-[0.76rem] text-faint">
                Goal reminders arrive on the FoxOS desktop, and by Discord if you set them up in{' '}
                <button
                  type="button"
                  className="text-accent hover:underline"
                  onClick={() => launchApp('settings', { section: 'reminders' })}
                >
                  Settings &gt; Reminders
                </button>
                .
              </p>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-3">
            {active.length === 0 ? (
              <EmptyState
                icon={<Target size={30} />}
                title="No daily goals yet"
                hint="Track practice minutes, water, or anything you want to do every day."
                action={{ label: 'Add a goal', onClick: () => setView({ kind: 'edit', id: null }) }}
              />
            ) : (
              active.map((g) => row(g, true))
            )}
            {archived.length > 0 && (
              <section className="space-y-3 pt-3">
                <button
                  type="button"
                  className="flex items-center gap-1 text-[0.82rem] font-semibold text-muted hover:text-fg"
                  aria-expanded={showArchived}
                  onClick={() => setShowArchived((v) => !v)}
                >
                  {showArchived ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Archived ({archived.length})
                </button>
                {showArchived && archived.map((g) => row(g, false))}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
