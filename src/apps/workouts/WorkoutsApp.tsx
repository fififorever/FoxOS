import { useEffect, useState } from 'react'
import { Dumbbell, Flame, Plus } from 'lucide-react'
import { longestStreak, resilientStreak } from '@shared/care/stats'
import { targetForDay } from '@shared/care/goals'
import type { AppProps } from '@/os/apps/types'
import { careToday, careTimezone } from '@/os/care/services'
import { goalEntryStore, goalStore } from '@/os/care/stores'
import { useRecords } from '@/os/personal/recordStore'
import { workoutStore, workoutLogStore, type Workout } from '@/os/workouts/store'
import { useWindowTitle } from '@/os/windows/context'
import { Button, Segmented, TextInput } from '@/shell/ui/controls'
import { ProgressView } from './ProgressView'

const validAmount = (n: number) => Number.isFinite(n) && n > 0 && n <= 1_000_000
const validSets = (n: number) => validAmount(n) && Number.isInteger(n) && n <= 1000
const description = (w: { sets: number; amount: number; unit: string }) => `${w.sets} sets of ${w.amount} ${w.unit}`

function WorkoutForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Workout
  onSave: (value: Pick<Workout, 'name' | 'sets' | 'amount' | 'unit' | 'notes'>) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [sets, setSets] = useState(initial?.sets ?? 3)
  const [amount, setAmount] = useState(initial?.amount ?? 25)
  const [unit, setUnit] = useState(initial?.unit ?? 'reps')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  return (
    <form
      className="space-y-4 rounded-xl border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim() && unit.trim() && validSets(sets) && validAmount(amount))
          onSave({ name: name.trim(), sets, amount, unit: unit.trim(), notes: notes.trim() })
      }}
    >
      <label className="block space-y-1">
        Exercise
        <TextInput
          required
          maxLength={160}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Side-lying leg raises"
        />
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label>
          Sets
          <TextInput
            required
            type="number"
            min={1}
            max={1000}
            step={1}
            value={sets}
            onChange={(e) => setSets(e.target.valueAsNumber)}
          />
        </label>
        <label>
          Amount per set
          <TextInput
            required
            type="number"
            min={0.01}
            max={1_000_000}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.valueAsNumber)}
          />
        </label>
        <label>
          Unit
          <TextInput
            required
            maxLength={40}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="reps, seconds, minutes…"
          />
        </label>
      </div>
      <label className="block">
        Notes
        <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Form cues or equipment" />
      </label>
      <div className="flex gap-2">
        <Button type="submit" variant="primary">
          Save exercise
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

function LogForm({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const [sets, setSets] = useState(workout.sets)
  const [amount, setAmount] = useState(workout.amount)
  const [day, setDay] = useState(careToday())
  const [notes, setNotes] = useState('')
  return (
    <form
      className="mt-3 space-y-3 border-t border-line pt-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!validSets(sets) || !validAmount(amount) || !day || day > careToday()) return
        workoutLogStore.create({
          workoutId: workout.id,
          name: workout.name,
          sets,
          amount,
          unit: workout.unit,
          day,
          notes,
        })
        onClose()
      }}
    >
      <p className="text-sm text-muted">Log what you completed. Adjust amounts for this session.</p>
      <div className="grid grid-cols-3 gap-3">
        <label>
          Sets
          <TextInput
            type="number"
            required
            min={1}
            max={1000}
            step={1}
            value={sets}
            onChange={(e) => setSets(e.target.valueAsNumber)}
          />
        </label>
        <label>
          {workout.unit} per set
          <TextInput
            type="number"
            required
            min={0.01}
            max={1_000_000}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.valueAsNumber)}
          />
        </label>
        <label>
          Date
          <TextInput type="date" required max={careToday()} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      <TextInput
        aria-label="Session notes"
        placeholder="Session notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="primary">
          Log workout
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  )
}

export function WorkoutsApp(_props: AppProps) {
  useWindowTitle('Workouts')
  const workouts = useRecords(workoutStore)
  const logs = useRecords(workoutLogStore)
  const goals = useRecords(goalStore)
  const entries = useRecords(goalEntryStore)
  const workoutsLoaded = workoutStore((s) => s.loaded)
  const logsLoaded = workoutLogStore((s) => s.loaded)
  const entriesLoaded = goalEntryStore((s) => s.loaded)
  const loaded = workoutsLoaded && logsLoaded
  const [view, setView] = useState<'exercises' | 'history' | 'progress'>('exercises')
  const [editor, setEditor] = useState<Workout | 'new' | null>(null)
  const [logging, setLogging] = useState<string | null>(null)
  const [archived, setArchived] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
  const days = new Set(logs.filter((l) => l.day <= careToday()).map((l) => l.day))
  const streak = resilientStreak(days, new Date(), careTimezone())
  const best = Math.max(longestStreak(days), streak.current)
  const legacy = goals.filter(
    (g) =>
      g.kind !== 'VOLUME' &&
      /workout|exercise|fitness/i.test(g.category) &&
      !workouts.some((w) => w.sourceGoalId === g.id),
  )
  const importGoals = async () => {
    // Deterministic ids make repeated imports safe, including across instances.
    for (const goal of legacy) {
      const now = Date.now()
      const id = `goal-${goal.id}`
      const unit = goal.kind === 'DURATION' ? 'minutes' : goal.unitLabel || 'reps'
      workoutStore.upsert({
        id,
        created: goal.created,
        modified: now,
        name: goal.name,
        sets: 1,
        amount: targetForDay(goal.targets, careToday()) || 1,
        unit,
        notes: 'Imported from Goals',
        archived: !goal.isActive,
        sourceGoalId: goal.id,
      })
      for (const entry of entries.filter((e) => e.goalId === goal.id && e.amount > 0)) {
        workoutLogStore.upsert({
          id: `goalentry-${entry.id}`,
          created: entry.created,
          modified: now,
          workoutId: id,
          name: goal.name,
          sets: 1,
          amount: entry.amount,
          unit,
          day: entry.day,
          notes: 'Imported from Goals',
          sourceEntryId: entry.id,
        })
      }
    }
    await Promise.all([workoutStore.flush(), workoutLogStore.flush()])
  }
  return (
    <div className="h-full overflow-auto p-5 text-sm">
      <header className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <Dumbbell />
            Workouts
          </h1>
          <p className="mt-1 text-muted">Your exercises, at your pace.</p>
        </div>
        <Button
          disabled={!loaded}
          onClick={() => {
            setEditor('new')
            setView('exercises')
          }}
        >
          <Plus size={15} />
          New exercise
        </Button>
      </header>
      <div className="mb-5 grid grid-cols-3 gap-3">
        {[
          ['Current streak', `${streak.current} days`],
          ['Best streak', `${best} days`],
          ['Sessions', String(logs.length)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-hover/40 p-3">
            <div className="text-muted">{label}</div>
            <div className="mt-1 text-xl font-semibold">{value}</div>
          </div>
        ))}
      </div>
      <p className="mb-4 flex items-center gap-2 text-xs text-muted">
        <Flame size={14} />A logged workout counts toward your daily streak. Like medications, occasional single rest
        days receive grace.{streak.bridgedDays.length > 0 && ` Held rest days: ${streak.bridgedDays.join(', ')}.`}
      </p>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'exercises', label: 'Exercises' },
          { value: 'history', label: 'History' },
          { value: 'progress', label: 'Progress' },
        ]}
      />
      {!loaded ? (
        <p className="mt-5 text-muted">Loading workouts…</p>
      ) : (
        <div className="mt-4 space-y-3">
          {view === 'progress' ? (
            <ProgressView workouts={workouts} logs={logs} />
          ) : view === 'exercises' ? (
            <>
              {legacy.length > 0 && entriesLoaded && (
                <div className="rounded-xl border border-line p-3">
                  <p className="mb-2">
                    Bring {legacy.length} workout goals and their history into Workouts. The original goals stay
                    available; archive them there when ready.
                  </p>
                  <Button onClick={() => void importGoals()}>Import from Goals</Button>
                </div>
              )}
              {editor && (
                <WorkoutForm
                  key={editor === 'new' ? 'new' : editor.id}
                  initial={editor === 'new' ? undefined : editor}
                  onCancel={() => setEditor(null)}
                  onSave={(value) => {
                    if (editor === 'new') workoutStore.create(value)
                    else workoutStore.update(editor.id, value)
                    setEditor(null)
                  }}
                />
              )}
              <label className="flex items-center gap-2 text-muted">
                <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
                Show archived exercises
              </label>
              {workouts
                .filter((w) => archived || !w.archived)
                .map((w) => (
                  <article key={w.id} className="rounded-xl border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-semibold">
                          {w.name}
                          {w.archived && ' (archived)'}
                        </h2>
                        <p className="text-muted">{description(w)}</p>
                        {w.notes && <p className="mt-1 text-xs text-faint">{w.notes}</p>}
                        <p className="mt-1 text-xs text-accent">
                          {logs.filter((l) => l.workoutId === w.id && l.day === careToday()).length} sessions today
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button onClick={() => setLogging(w.id)}>Log</Button>
                        <Button onClick={() => setEditor(w)}>Edit</Button>
                        <Button onClick={() => workoutStore.update(w.id, { archived: !w.archived })}>
                          {w.archived ? 'Restore' : 'Archive'}
                        </Button>
                      </div>
                    </div>
                    {logging === w.id && <LogForm workout={w} onClose={() => setLogging(null)} />}
                  </article>
                ))}
              {workouts.length === 0 && !editor && (
                <div className="py-10 text-center text-muted">
                  Add your first exercise, such as Side-lying leg raises — 3 sets of 25 reps.
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-xs text-muted">
                History preserves the exercise name and amounts completed, even when you edit the plan.
              </p>
              {[...logs]
                .sort((a, b) => b.day.localeCompare(a.day) || b.created - a.created)
                .map((log) => (
                  <article
                    key={log.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line p-3"
                  >
                    <div>
                      <p className="font-semibold">{log.name}</p>
                      <p className="text-muted">
                        {log.day} · {description(log)}
                      </p>
                      {log.notes && <p className="text-xs text-faint">{log.notes}</p>}
                    </div>
                    <Button onClick={() => workoutLogStore.remove(log.id)}>Undo log</Button>
                  </article>
                ))}
              {logs.length === 0 && (
                <p className="py-10 text-center text-muted">Your completed workouts will appear here.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
