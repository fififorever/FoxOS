import { useEffect, useState } from 'react'
import { Pause, Play, Plus, Target, X } from 'lucide-react'
import {
  formatGoalAmount,
  formatGoalProgress,
  goalUnitName,
  remainingInContainers,
  toBaseUnits,
} from '@shared/care/goals'
import type { Goal, GoalEntry } from '@shared/care/models'
import { logGoalEntry } from '@/os/care/services'
import { goalEntryStore } from '@/os/care/stores'
import { notify, useNotifications } from '@/os/notifications/store'
import { dialogs } from '@/os/ui/dialogs'
import { cn } from '@/lib/format'
import { Button, EmptyState, TextInput } from '@/shell/ui/controls'
import { formatElapsed, getRunningTimer, startTimer, stopTimer, type RunningTimer } from './goalTimer'
import { goalToday, groupByCategory, presetButtonLabel } from './goalUtils'

const UNDO_MS = 5_000

type Props = { goals: Goal[]; entries: GoalEntry[]; onCreate: () => void; onOpen: (id: string) => void }

/** "Today's goals": progress bars with one-tap logging (presets, custom amount, timer) and Undo. */
export function TodayView({ goals, entries, onCreate, onOpen }: Props) {
  const [timer, setTimer] = useState<RunningTimer | null>(() => getRunningTimer())
  const [now, setNow] = useState(() => Date.now())
  const [customFor, setCustomFor] = useState<string | null>(null)
  const [customValue, setCustomValue] = useState('')

  // Tick once a second only while a timer is running.
  useEffect(() => {
    if (!timer) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(interval)
  }, [timer])

  const log = (goal: Goal, amount: number) => {
    const entry = logGoalEntry(goal, amount)
    if (!entry) {
      notify({
        title: 'Not logged',
        message: 'That amount is out of range for this goal.',
        icon: 'goals',
        tone: 'error',
      })
      return
    }
    const id = notify({
      title: `Logged ${formatGoalAmount(amount, goal)}`,
      message: goal.name,
      icon: 'goals',
      duration: UNDO_MS,
      action: {
        label: 'Undo',
        run: () => {
          goalEntryStore.remove(entry.id)
          useNotifications.getState().remove(id)
        },
      },
    })
  }

  const submitCustom = (goal: Goal) => {
    const value = Number(customValue)
    if (!Number.isFinite(value) || value <= 0) return
    setCustomFor(null)
    setCustomValue('')
    log(goal, toBaseUnits(value, goal))
  }

  const toggleTimer = async (goal: Goal) => {
    if (timer?.goalId === goal.id) {
      const minutes = stopTimer(timer)
      setTimer(null)
      if (minutes === null) {
        notify({
          title: 'Too short to log',
          message: "That session was under 10 seconds, so it wasn't logged.",
          icon: 'goals',
        })
        return
      }
      log(goal, minutes)
      return
    }
    if (timer) {
      const running = goals.find((g) => g.id === timer.goalId)
      const ok = await dialogs.confirm(`Stop the ${running?.name ?? 'other'} timer?`, {
        message: 'It will be logged first, then this timer starts.',
        confirmLabel: 'Stop and switch',
      })
      if (!ok) return
      const minutes = stopTimer(timer)
      if (running && minutes !== null) log(running, minutes)
    }
    setTimer(startTimer(goal.id))
  }

  const active = goals.filter((g) => g.isActive)
  if (active.length === 0) {
    return (
      <EmptyState
        icon={<Target size={30} />}
        title="No daily goals yet"
        hint="Track workouts, water, or anything you want to do every day."
        action={{ label: 'Set up a daily goal', onClick: onCreate }}
      />
    )
  }

  return (
    <div className="space-y-6">
      {groupByCategory(active).map(([category, items]) => (
        <section key={category || '_'} className="space-y-4">
          {category && <h3 className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{category}</h3>}
          {items.map((goal) => {
            const { target, progress, met } = goalToday(goal, entries)
            const percent = target ? Math.min(100, (progress / target) * 100) : 0
            const running = timer?.goalId === goal.id
            const hint =
              goal.kind === 'VOLUME' && target !== null ? remainingInContainers(target - progress, goal.presets) : null
            return (
              <div key={goal.id} className="space-y-2 rounded-xl border border-line bg-hover/40 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpen(goal.id)}
                    className="truncate text-left text-[0.92rem] font-semibold hover:text-accent"
                  >
                    {met && <span aria-hidden>✅ </span>}
                    {goal.name}
                  </button>
                  <span className="shrink-0 text-[0.84rem] text-muted tabular-nums">
                    {target !== null ? formatGoalProgress(progress, target, goal) : formatGoalAmount(progress, goal)}
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-line"
                  role="progressbar"
                  aria-label={`${goal.name} progress`}
                  aria-valuenow={Math.round(percent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={cn('h-full rounded-full transition-all', met ? 'bg-emerald-500' : 'bg-accent')}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                {hint && !met && (
                  <div className="text-[0.76rem] text-faint">{hint[0].toUpperCase() + hint.slice(1)}</div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {goal.kind === 'DURATION' && (
                    <Button
                      variant={running ? 'danger' : 'primary'}
                      onClick={() => void toggleTimer(goal)}
                      className="tabular-nums"
                    >
                      {running && timer ? (
                        <>
                          <Pause size={13} /> Stop {formatElapsed(now - timer.startedAt)}
                        </>
                      ) : (
                        <>
                          <Play size={13} /> Start
                        </>
                      )}
                    </Button>
                  )}
                  {goal.presets.map((preset, index) => (
                    <Button key={`${preset.label}-${index}`} onClick={() => log(goal, preset.amount)}>
                      {presetButtonLabel(preset, goal)}
                    </Button>
                  ))}
                  {customFor === goal.id ? (
                    <form
                      className="flex items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        submitCustom(goal)
                      }}
                    >
                      <TextInput
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        autoFocus
                        required
                        aria-label={`Amount in ${goalUnitName(goal)}`}
                        placeholder={goalUnitName(goal)}
                        value={customValue}
                        onChange={(e) => setCustomValue(e.target.value)}
                        onKeyDown={(e) => e.key === 'Escape' && setCustomFor(null)}
                        className="w-24"
                      />
                      <Button type="submit" variant="primary">
                        Add
                      </Button>
                      <Button variant="ghost" aria-label="Cancel" onClick={() => setCustomFor(null)}>
                        <X size={14} />
                      </Button>
                    </form>
                  ) : (
                    <Button
                      variant="ghost"
                      aria-label={`Log a custom amount of ${goal.name}`}
                      onClick={() => {
                        setCustomFor(goal.id)
                        setCustomValue('')
                      }}
                    >
                      <Plus size={13} /> Amount
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}
