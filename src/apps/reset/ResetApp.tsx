import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Pause, Pencil, Play, Plus, Shuffle, SkipForward, Sparkles, Trash2 } from 'lucide-react'
import { kvGet, kvSet } from '@/os/kv'
import { useWindowTitle } from '@/os/windows/context'
import { uid } from '@/lib/id'
import { cn } from '@/lib/format'
import { Button, IconButton, TextInput } from '@/shell/ui/controls'

const TASKS_KEY = 'reset.tasks'

type ResetTask = { id: string; text: string; minutes: number }

const DEFAULT_TASKS: [string, number][] = [
  ['Pick up trash', 1],
  ['Put clothes away', 2],
  ['Clear desk', 2],
  ['Make bed', 2],
  ['Put 5 things where they belong', 1],
  ['Wipe a surface', 2],
  ['Take dishes to kitchen', 1],
  ['Empty a bin', 1],
  ['Open a window', 1],
  ['Water plants', 1],
]

function loadTasks(): ResetTask[] {
  const saved = kvGet<ResetTask[] | null>(TASKS_KEY, null)
  if (saved) return saved
  const seeded = DEFAULT_TASKS.map(([text, minutes]) => ({ id: uid(), text, minutes }))
  kvSet(TASKS_KEY, seeded)
  return seeded
}

/** Random order, then greedily keep tasks that still fit the time budget. */
function buildSequence(tasks: ResetTask[], budget: number): ResetTask[] {
  const shuffled = [...tasks].sort(() => Math.random() - 0.5)
  const out: ResetTask[] = []
  let used = 0
  for (const task of shuffled) {
    if (task.minutes > 0 && used + task.minutes <= budget) {
      out.push(task)
      used += task.minutes
    }
  }
  return out
}

const PRESETS = [5, 10, 20]

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

export function ResetApp() {
  useWindowTitle('Reset')
  const [tasks, setTasks] = useState<ResetTask[]>(loadTasks)
  const [budget, setBudget] = useState(10)
  const [custom, setCustom] = useState('')
  const [sequence, setSequence] = useState<ResetTask[]>(() => buildSequence(loadTasks(), 10))
  const [mode, setMode] = useState<'plan' | 'run' | 'done' | 'edit'>('plan')

  const saveTasks = (next: ResetTask[]) => {
    setTasks(next)
    kvSet(TASKS_KEY, next)
  }

  const choose = (minutes: number) => {
    setBudget(minutes)
    setSequence(buildSequence(tasks, minutes))
  }

  if (mode === 'edit') {
    return (
      <TaskEditor
        tasks={tasks}
        onChange={saveTasks}
        onBack={() => {
          setSequence(buildSequence(tasks, budget))
          setMode('plan')
        }}
      />
    )
  }
  if (mode === 'run')
    return <Runner sequence={sequence} onFinish={() => setMode('done')} onQuit={() => setMode('plan')} />
  if (mode === 'done') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
        <Sparkles size={30} className="text-accent" />
        <div className="text-[1.4rem] font-semibold">Reset done.</div>
        <div className="text-[0.88rem] text-muted">Your space is a little lighter than it was.</div>
        <Button
          variant="primary"
          className="mt-4"
          onClick={() => {
            setSequence(buildSequence(tasks, budget))
            setMode('plan')
          }}
        >
          Back to start
        </Button>
      </div>
    )
  }

  const total = sequence.reduce((sum, t) => sum + t.minutes, 0)

  return (
    <div className="flex h-full flex-col px-7 py-6">
      <div className="flex items-center justify-between">
        <h2 className="text-[1.3rem] font-semibold">{budget} minute reset</h2>
        <Button variant="ghost" onClick={() => setMode('edit')}>
          <Pencil size={13} /> Edit tasks
        </Button>
      </div>
      <p className="mt-1 text-[0.82rem] text-muted">A short list so you don't have to decide where to start.</p>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => choose(m)}
            className={cn(
              'h-8 rounded-full px-3.5 text-[0.82rem] ring-1',
              budget === m ? 'bg-accent text-accent-fg ring-accent' : 'text-muted ring-line hover:bg-hover',
            )}
          >
            {m} min
          </button>
        ))}
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            const minutes = Math.round(Number(custom))
            if (minutes > 0 && minutes <= 240) choose(minutes)
          }}
        >
          <TextInput
            type="number"
            min={1}
            max={240}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Custom"
            className="w-24"
            aria-label="Custom minutes"
          />
          <Button type="submit" disabled={!custom}>
            Set
          </Button>
        </form>
      </div>

      <ol className="mt-5 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {sequence.length === 0 && (
          <li className="py-6 text-center text-[0.84rem] text-faint">
            No tasks fit in {budget} minutes. Add shorter tasks or pick more time.
          </li>
        )}
        {sequence.map((task, i) => (
          <li key={task.id} className="flex items-center gap-3 rounded-xl bg-hover/60 px-4 py-2.5 ring-1 ring-line">
            <span className="w-5 text-right text-[0.86rem] font-semibold text-accent tabular-nums">{i + 1}.</span>
            <span className="flex-1 text-[0.94rem]">{task.text}</span>
            <span className="text-[0.76rem] text-faint">{task.minutes} min</span>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex items-center justify-between">
        <span className="text-[0.8rem] text-faint">
          {sequence.length} task{sequence.length === 1 ? '' : 's'} · about {total} min
        </span>
        <div className="flex gap-2">
          <Button onClick={() => setSequence(buildSequence(tasks, budget))}>
            <Shuffle size={14} /> Shuffle
          </Button>
          <Button variant="primary" disabled={sequence.length === 0} onClick={() => setMode('run')}>
            <Play size={14} /> Start
          </Button>
        </div>
      </div>
    </div>
  )
}

function Runner({ sequence, onFinish, onQuit }: { sequence: ResetTask[]; onFinish: () => void; onQuit: () => void }) {
  const [index, setIndex] = useState(0)
  const [remaining, setRemaining] = useState(sequence[0].minutes * 60)
  const [paused, setPaused] = useState(false)
  const task = sequence[index]

  useEffect(() => {
    if (paused || remaining <= 0) return
    const timer = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000)
    return () => clearInterval(timer)
  }, [paused, remaining])

  const next = () => {
    if (index + 1 >= sequence.length) return onFinish()
    setIndex(index + 1)
    setRemaining(sequence[index + 1].minutes * 60)
    setPaused(false)
  }

  const progress = index / sequence.length

  return (
    <div className="flex h-full flex-col px-7 py-6">
      <div className="flex items-center gap-3">
        <IconButton aria-label="Stop" title="Stop" onClick={onQuit}>
          <ArrowLeft size={16} />
        </IconButton>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <span className="text-[0.78rem] text-faint tabular-nums">
          {index + 1} / {sequence.length}
        </span>
      </div>

      <div key={task.id} className="animate-pop-in flex flex-1 flex-col items-center justify-center text-center">
        <div className="text-[0.82rem] text-muted">Step {index + 1}</div>
        <div className="mt-2 max-w-md text-[2rem] leading-tight font-semibold">{task.text}</div>
        <div
          className={cn('mt-6 text-[3rem] font-extralight tabular-nums', remaining === 0 ? 'text-accent' : 'text-fg')}
        >
          {clock(remaining)}
        </div>
        {remaining === 0 && <div className="text-[0.82rem] text-muted">Time's up. Move on when you're ready.</div>}
        {sequence[index + 1] && <div className="mt-6 text-[0.8rem] text-faint">Next: {sequence[index + 1].text}</div>}
      </div>

      <div className="flex justify-center gap-2">
        <Button onClick={() => setPaused(!paused)} disabled={remaining === 0}>
          {paused ? <Play size={14} /> : <Pause size={14} />} {paused ? 'Resume' : 'Pause'}
        </Button>
        <Button onClick={next}>
          <SkipForward size={14} /> Skip
        </Button>
        <Button variant="primary" onClick={next}>
          <Check size={14} /> {index + 1 >= sequence.length ? 'Finish' : 'Done, next'}
        </Button>
      </div>
    </div>
  )
}

function TaskEditor({
  tasks,
  onChange,
  onBack,
}: {
  tasks: ResetTask[]
  onChange: (tasks: ResetTask[]) => void
  onBack: () => void
}) {
  const [text, setText] = useState('')
  const [minutes, setMinutes] = useState('1')
  const update = (id: string, change: Partial<ResetTask>) =>
    onChange(tasks.map((t) => (t.id === id ? { ...t, ...change } : t)))
  const add = () => {
    if (!text.trim()) return
    onChange([...tasks, { id: uid(), text: text.trim(), minutes: Math.max(1, Math.round(Number(minutes)) || 1) }])
    setText('')
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <IconButton aria-label="Back" onClick={onBack}>
          <ArrowLeft size={16} />
        </IconButton>
        <span className="text-[0.9rem] font-medium">Reset tasks</span>
      </div>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-4">
        {tasks.map((task) => (
          <div key={task.id} className="flex items-center gap-2">
            <TextInput
              value={task.text}
              onChange={(e) => update(task.id, { text: e.target.value })}
              aria-label="Task"
            />
            <TextInput
              type="number"
              min={1}
              value={task.minutes}
              onChange={(e) => update(task.id, { minutes: Math.max(1, Math.round(Number(e.target.value)) || 1) })}
              className="w-20"
              aria-label="Minutes"
            />
            <span className="text-[0.76rem] text-faint">min</span>
            <IconButton aria-label="Remove task" onClick={() => onChange(tasks.filter((t) => t.id !== task.id))}>
              <Trash2 size={14} />
            </IconButton>
          </div>
        ))}
        {tasks.length === 0 && <div className="py-3 text-[0.82rem] text-faint">No tasks yet.</div>}
        <div className="flex items-center gap-2 pt-3">
          <TextInput
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder="New task"
          />
          <TextInput
            type="number"
            min={1}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className="w-20"
            aria-label="Minutes for new task"
          />
          <span className="text-[0.76rem] text-faint">min</span>
          <Button onClick={add} disabled={!text.trim()}>
            <Plus size={14} /> Add
          </Button>
        </div>
      </div>
    </div>
  )
}
