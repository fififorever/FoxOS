import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import type { Reward } from '@shared/care/stats'
import { kvGet, kvSet } from '@/os/kv'

// Calm, earned-only rewards. No counts, progress bars or locked silhouettes: showing
// what you'd need to "grind for" creates pressure, which this surface avoids.
const PRESENTATION: Record<string, { emoji: string; note: string }> = {
  first_light: { emoji: '🌅', note: 'You started. That’s the hardest part.' },
  steady_hand: { emoji: '🤲', note: 'A week of showing up.' },
  gentle_return: { emoji: '🍃', note: 'You came back. That counts more than never leaving.' },
  quiet_consistency: { emoji: '🌾', note: 'Most days, not every day. That’s real consistency.' },
  inner_weather: { emoji: '🌤️', note: 'Noticing how you feel is its own practice.' },
  honest_skies: { emoji: '🌗', note: 'You’ve logged the hard days too. That’s honesty, not failure.' },
  tended_garden: { emoji: '🪴', note: 'A month of tending.' },
  season_change: { emoji: '🍂', note: 'You’ve moved through seasons with this.' },
  found_thread: { emoji: '🧵', note: 'You missed a check-in and came back anyway.' },
  weathered: { emoji: '🌧️', note: 'You wrote down a hard day instead of hiding it.' },
  steady_pulse: { emoji: '🫀', note: 'A rhythm, not a streak.' },
  kept_words: { emoji: '✍️', note: 'Ten times you had something to say.' },
  night_watch: { emoji: '🌙', note: 'You’ve been paying attention to your sleep.' },
  whole_picture: { emoji: '🔭', note: 'One check-in with the whole picture filled in.' },
  toolkit: { emoji: '🧰', note: 'You built yourself something to reach for.' },
  long_light: { emoji: '🕯️', note: 'Months of checking in with yourself.' },
}

const SEEN_KEY = 'wellbeing.keepsakesSeen'

/** "A and B", "A, B, and C", "A, B, C, and 3 more". */
function phrase(names: string[], cap = 3): string {
  if (names.length === 1) return names[0]
  const shown = names.slice(0, cap)
  const rest = names.length - shown.length
  if (rest > 0) return `${shown.join(', ')}, and ${rest} more`
  const last = shown.pop()!
  return shown.length > 1 ? `${shown.join(', ')}, and ${last}` : `${shown[0]} and ${last}`
}

export function Keepsakes({ rewards }: { rewards: Reward[] }) {
  const chips = useMemo(() => rewards.filter((r) => PRESENTATION[r.id]), [rewards])
  const [newlyEarned, setNewlyEarned] = useState<Reward[]>([])
  const ids = chips.map((c) => c.id).join(',')

  // Acknowledge every unseen keepsake at once, then remember them as seen.
  useEffect(() => {
    if (!chips.length) return
    const seen = new Set(kvGet<string[]>(SEEN_KEY, []))
    setNewlyEarned(chips.filter((r) => !seen.has(r.id)))
    kvSet(
      SEEN_KEY,
      chips.map((r) => r.id),
    )
  }, [ids])

  if (!chips.length) return null
  return (
    <div className="space-y-3 rounded-xl border border-line bg-hover/40 p-4">
      {newlyEarned.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-accent/15 px-3 py-2 text-[0.84rem]">
          <span>
            {newlyEarned.length === 1 ? 'A new keepsake: ' : `${newlyEarned.length} new keepsakes: `}
            <span className="font-semibold">{phrase(newlyEarned.map((r) => r.name))}</span>.
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setNewlyEarned([])}
            className="shrink-0 text-faint hover:text-fg"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {chips.map((reward) => {
          const { emoji, note } = PRESENTATION[reward.id]
          return (
            <span
              key={reward.id}
              title={note}
              className="inline-flex items-center gap-1.5 rounded-full bg-input px-3 py-1.5 text-[0.84rem] ring-1 ring-line"
            >
              <span aria-hidden>{emoji}</span>
              {reward.name}
            </span>
          )
        })}
      </div>
    </div>
  )
}
