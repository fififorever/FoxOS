import { useMemo, useState } from 'react'
import { Sprout } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { launchApp } from '@/os/launch'
import { ideaTitle } from '@/os/personal/links'
import type { Idea } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { ideaStore } from '@/os/personal/stores'
import { relativeDay, toDateString } from '@/lib/dates'
import { cn } from '@/lib/format'
import { EmptyState, Switch } from '@/shell/ui/controls'
import { IDEA_STATUS_LABELS } from '../ideas/labels'

type Stage = 'seedling' | 'sprout' | 'tree' | 'fallen'

const STAGES: Record<Stage, { emoji: string; label: string; rule: string; size: number }> = {
  seedling: {
    emoji: '🌱',
    label: 'Seedling',
    rule: 'A new idea, still in the inbox and not revisited much.',
    size: 26,
  },
  sprout: {
    emoji: '🌿',
    label: 'Growing',
    rule: 'Revisited at least twice, or marked Interesting or Planning.',
    size: 34,
  },
  tree: { emoji: '🌳', label: 'Established', rule: 'Being built, completed, or linked to a project.', size: 46 },
  fallen: { emoji: '🍂', label: 'Fallen leaf', rule: 'Abandoned or archived.', size: 24 },
}

/** The plant is derived only from stored metadata: status, project link and revisit count. */
function stageOf(idea: Idea): Stage {
  if (idea.status === 'abandoned' || idea.archived) return 'fallen'
  if (idea.status === 'building' || idea.status === 'completed' || idea.projectId) return 'tree'
  if (idea.revisits >= 2 || idea.status === 'interesting' || idea.status === 'planning') return 'sprout'
  return 'seedling'
}

/** Stable pseudo-random numbers from an id, so every plant keeps its spot across reloads. */
function hash(id: string, salt: number): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10000) / 10000
}

export function GardenApp(_props: AppProps) {
  const ideas = useRecords(ideaStore)
  const [showFallen, setShowFallen] = useState(true)
  const [hover, setHover] = useState<string | null>(null)

  const plants = useMemo(
    () =>
      ideas
        .map((idea) => ({ idea, stage: stageOf(idea), x: 4 + hash(idea.id, 1) * 92, y: 12 + hash(idea.id, 2) * 78 }))
        .filter((p) => showFallen || p.stage !== 'fallen')
        // Draw back-to-front so lower plants overlap higher ones.
        .sort((a, b) => a.y - b.y),
    [ideas, showFallen],
  )

  const counts = ideas.reduce<Record<Stage, number>>(
    (acc, idea) => ({ ...acc, [stageOf(idea)]: acc[stageOf(idea)] + 1 }),
    { seedling: 0, sprout: 0, tree: 0, fallen: 0 },
  )

  if (ideas.length === 0) {
    return (
      <EmptyState
        icon={<Sprout size={30} />}
        title="The garden is empty"
        hint="Every idea you capture is planted here as a seedling. Revisit it, plan it or build it, and watch it grow."
        action={{ label: 'Open ideas', onClick: () => launchApp('ideas') }}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,rgb(120_170_220/0.18),transparent_60%),linear-gradient(180deg,rgb(40_70_50/0.35)_0%,rgb(55_85_45/0.55)_45%,rgb(70_60_35/0.6)_100%)]">
        {/* Decorative garden rows */}
        {[30, 52, 74, 92].map((top) => (
          <div
            key={top}
            className="pointer-events-none absolute inset-x-6 h-px bg-[rgb(255_255_255/0.06)]"
            style={{ top: `${top}%` }}
          />
        ))}
        {plants.map(({ idea, stage, x, y }) => {
          const info = STAGES[stage]
          return (
            <button
              key={idea.id}
              type="button"
              onClick={() => launchApp('ideas', { id: idea.id })}
              onMouseEnter={() => setHover(idea.id)}
              onMouseLeave={() => setHover((h) => (h === idea.id ? null : h))}
              aria-label={`${ideaTitle(idea)} (${info.label})`}
              className={cn(
                'absolute -translate-x-1/2 -translate-y-full transition-transform hover:scale-125',
                stage === 'fallen' && 'opacity-70',
              )}
              style={{ left: `${x}%`, top: `${y + 8}%`, fontSize: info.size, lineHeight: 1, zIndex: Math.round(y) }}
            >
              <span className="drop-shadow-[0_3px_3px_rgb(0_0_0/0.35)]">{info.emoji}</span>
              {hover === idea.id && (
                <span className="glass absolute bottom-full left-1/2 z-50 mb-2 w-56 -translate-x-1/2 rounded-xl bg-elevated p-2.5 text-left text-fg shadow-window">
                  <span className="block truncate text-[0.82rem] font-semibold">{ideaTitle(idea)}</span>
                  <span className="mt-0.5 block text-[0.72rem] text-muted">
                    {info.label} · {IDEA_STATUS_LABELS[idea.status]}
                    {idea.archived && ' · archived'}
                  </span>
                  <span className="block text-[0.72rem] text-faint">
                    Planted {relativeDay(toDateString(idea.created))} · revisited {idea.revisits} time
                    {idea.revisits === 1 ? '' : 's'}
                  </span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-2.5">
        {(Object.keys(STAGES) as Stage[]).map((stage) => (
          <span key={stage} className="flex items-center gap-1.5 text-[0.78rem]" title={STAGES[stage].rule}>
            <span className="text-[1rem]">{STAGES[stage].emoji}</span>
            <span className="text-muted">{STAGES[stage].label}</span>
            <span className="text-faint tabular-nums">{counts[stage]}</span>
          </span>
        ))}
        <label className="ml-auto flex items-center gap-2 text-[0.78rem] text-muted">
          Show fallen leaves
          <Switch label="Show fallen leaves" checked={showFallen} onChange={setShowFallen} />
        </label>
        <p className="w-full text-[0.72rem] text-faint">
          Plants grow from what is stored about each idea: its status, whether it links to a project, and how often you
          reopen it. Hover a plant to see why it looks the way it does.
        </p>
      </div>
    </div>
  )
}
