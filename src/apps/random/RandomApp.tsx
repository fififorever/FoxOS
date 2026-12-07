import { useState } from 'react'
import { ArrowLeft, Dices, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { kvGet, kvSet } from '@/os/kv'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { cn } from '@/lib/format'
import { Button, IconButton, TextInput } from '@/shell/ui/controls'

const POOLS_KEY = 'random.pools'

const CATEGORIES = ['productive', 'creative', 'relaxing', 'social', 'technical', 'random'] as const
type Category = (typeof CATEGORIES)[number]
type Pools = Record<Category, string[]>

const LABELS: Record<Category, string> = {
  productive: 'Something productive',
  creative: 'Something creative',
  relaxing: 'Something relaxing',
  social: 'Something social',
  technical: 'Something technical',
  random: 'Something random',
}

const DEFAULT_POOLS: Pools = {
  productive: [
    'Clear out one inbox, any inbox.',
    'Write down the three things that matter this week.',
    'Finish the smallest open task on a project.',
    'Spend 15 minutes on something you keep postponing.',
    'Tidy one folder in Files.',
    'Plan tomorrow in five lines.',
  ],
  creative: [
    "Build a tiny UI component you've never built before.",
    'Sketch something on paper for ten minutes.',
    'Write a short story in exactly 50 words.',
    'Redesign an app icon you use every day.',
    'Make a playlist for a mood that has no name.',
    'Take a photo of something ordinary from a strange angle.',
  ],
  relaxing: [
    'Make a hot drink and drink it without a screen.',
    'Go for a short walk with no destination.',
    'Stretch for five minutes.',
    'Listen to one album start to finish.',
    'Read a few pages of a book.',
    'Sit by a window and do nothing for a bit.',
  ],
  social: [
    "Message a friend you haven't talked to in a while.",
    'Share something you made with someone.',
    'Call a family member.',
    'Ask someone a question you are genuinely curious about.',
    'Thank someone for something specific.',
    'Plan a small get-together.',
  ],
  technical: [
    'Read the source of a library you use.',
    'Write a test for code that has none.',
    'Learn one new shortcut in your editor.',
    'Automate a task you did manually this week.',
    'Refactor the function you are least proud of.',
    'Save a useful snippet in Developer.',
  ],
  random: [
    'Learn the history of a word you used today.',
    'Cook something with an ingredient you rarely use.',
    'Rearrange one thing in your room.',
    'Look up what happened on this date 100 years ago.',
    'Try writing with your other hand.',
    'Pick a random Wikipedia article and read it.',
  ],
}

function loadPools(): Pools {
  return { ...DEFAULT_POOLS, ...kvGet<Partial<Pools>>(POOLS_KEY, {}) }
}

export function RandomApp() {
  useWindowTitle('Random')
  const [pools, setPools] = useState<Pools>(loadPools)
  const [category, setCategory] = useState<Category | 'any'>('any')
  const [current, setCurrent] = useState<{ category: Category; text: string } | null>(null)
  const [editing, setEditing] = useState(false)

  const savePools = (next: Pools) => {
    setPools(next)
    kvSet(POOLS_KEY, next)
  }

  const draw = (from: Category | 'any' = category) => {
    const candidates = (from === 'any' ? CATEGORIES : [from]).flatMap((c) =>
      pools[c].map((text) => ({ category: c, text })),
    )
    // Avoid showing the same suggestion twice in a row when there is any alternative.
    const fresh = candidates.filter((c) => c.text !== current?.text)
    const pool = fresh.length ? fresh : candidates
    setCurrent(pool.length ? pool[Math.floor(Math.random() * pool.length)] : null)
  }

  if (editing) return <PoolEditor pools={pools} onChange={savePools} onBack={() => setEditing(false)} />

  return (
    <div className="flex h-full flex-col px-7 py-6">
      <div className="flex items-center justify-between">
        <h2 className="text-[0.76rem] font-semibold tracking-wide text-faint uppercase">Random</h2>
        <Button variant="ghost" onClick={() => setEditing(true)}>
          <Pencil size={13} /> Edit suggestions
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {(['any', ...CATEGORIES] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              setCategory(c)
              draw(c)
            }}
            className={cn(
              'h-7 rounded-full px-3 text-[0.8rem] ring-1 transition',
              category === c
                ? 'bg-accent text-accent-fg ring-accent'
                : 'text-muted ring-line hover:bg-hover hover:text-fg',
            )}
          >
            {c === 'any' ? 'Anything' : c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center text-center">
        {current ? (
          <div key={current.text} className="animate-pop-in max-w-md">
            <div className="text-[0.86rem] text-muted">Try {LABELS[current.category].toLowerCase()}.</div>
            <div className="mt-3 text-[1.55rem] leading-snug font-medium">"{current.text}"</div>
          </div>
        ) : (
          <div className="max-w-xs text-[0.9rem] text-faint">
            <Dices size={30} className="mx-auto mb-3" />
            {(category === 'any' ? CATEGORIES : [category]).every((c) => pools[c].length === 0)
              ? 'No suggestions in this category yet. Add some in Edit suggestions.'
              : 'Not sure what to do? Ask for a suggestion.'}
          </div>
        )}
        <Button variant="primary" className="mt-8 h-10 px-6" onClick={() => draw()}>
          <Dices size={16} /> {current ? 'Again' : 'Suggest something'}
        </Button>
      </div>
    </div>
  )
}

function PoolEditor({
  pools,
  onChange,
  onBack,
}: {
  pools: Pools
  onChange: (pools: Pools) => void
  onBack: () => void
}) {
  const [category, setCategory] = useState<Category>('productive')
  const [draft, setDraft] = useState('')
  const items = pools[category]
  const setItems = (next: string[]) => onChange({ ...pools, [category]: next })

  const add = () => {
    const text = draft.trim()
    if (!text) return
    setItems([...items, text])
    setDraft('')
  }

  const restore = async () => {
    const ok = await dialogs.confirm('Restore default suggestions?', {
      message: 'Your custom suggestions in every category will be replaced with the defaults.',
      confirmLabel: 'Restore',
      danger: true,
    })
    if (ok) onChange(DEFAULT_POOLS)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <IconButton aria-label="Back" onClick={onBack}>
          <ArrowLeft size={16} />
        </IconButton>
        <span className="flex-1 text-[0.9rem] font-medium">Edit suggestions</span>
        <Button variant="ghost" onClick={() => void restore()}>
          <RotateCcw size={13} /> Restore defaults
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <nav className="w-40 shrink-0 space-y-0.5 border-r border-line bg-sidebar p-2">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                'flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-left text-[0.84rem]',
                c === category ? 'bg-accent/15 text-fg' : 'text-muted hover:bg-hover',
              )}
            >
              {c[0].toUpperCase() + c.slice(1)}
              <span className="text-[0.72rem] text-faint">{pools[c].length}</span>
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto p-4">
          <div className="space-y-1.5">
            {items.map((item, index) => (
              <div key={index} className="flex items-center gap-2">
                <TextInput
                  value={item}
                  onChange={(e) => setItems(items.map((x, i) => (i === index ? e.target.value : x)))}
                  aria-label="Suggestion"
                />
                <IconButton
                  aria-label="Remove suggestion"
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            ))}
            {items.length === 0 && (
              <div className="py-3 text-[0.82rem] text-faint">No suggestions in this category.</div>
            )}
          </div>
          <div className="mt-3 flex gap-2">
            <TextInput
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              placeholder="New suggestion, then Enter"
            />
            <Button onClick={add} disabled={!draft.trim()}>
              <Plus size={14} /> Add
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
