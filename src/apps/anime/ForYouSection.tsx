import { useCallback, useEffect, useState } from 'react'
import { Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { cn } from '@/lib/format'
import { titleOf } from '@/os/anime/anilist'
import { recommendFor, type Recommendation } from '@/os/anime/recommend'
import { useAniList, useAnimeSettings } from '@/os/anime/store'
import { Button, EmptyState } from '@/shell/ui/controls'
import { MediaGrid, MediaTile } from './parts'

type Filter = 'all' | 'airing' | 'finished' | 'movies'

const FILTERS: { id: Filter; label: string; test: (r: Recommendation) => boolean }[] = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'airing', label: 'Airing now', test: (r) => r.media.status === 'RELEASING' },
  {
    id: 'finished',
    label: 'Finished series',
    test: (r) => r.media.status === 'FINISHED' && r.media.format !== 'MOVIE',
  },
  { id: 'movies', label: 'Movies', test: (r) => r.media.format === 'MOVIE' },
]

const PAGE = 30

// Kept across section switches; the Refresh button recomputes.
let cached: { key: string; recs: Promise<Recommendation[]> } | null = null

export function ForYouSection({ onOpen, onSettings }: { onOpen: (id: number) => void; onSettings: () => void }) {
  const status = useAniList((s) => s.status)
  const { showAdult, titleLanguage } = useAnimeSettings()
  const [recs, setRecs] = useState<Recommendation[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(PAGE)
  const userId = status?.connected ? status.viewer?.id : undefined

  const load = useCallback(
    (fresh: boolean) => {
      if (userId === undefined) return () => undefined
      const key = `${userId}|${showAdult}`
      if (fresh || cached?.key !== key) {
        cached = { key, recs: recommendFor(userId, { showAdult }) }
        cached.recs.catch(() => (cached = null))
      }
      let cancelled = false
      setRecs(null)
      setError(null)
      cached!.recs.then(
        (r) => !cancelled && setRecs(r),
        (e: Error) => !cancelled && setError(e.message),
      )
      return () => {
        cancelled = true
      }
    },
    [userId, showAdult],
  )

  useEffect(() => load(false), [load])

  if (!status)
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-faint" />
      </div>
    )
  if (!status.connected) {
    return (
      <EmptyState
        icon={<Sparkles size={30} />}
        title="Connect your AniList account"
        hint={
          status.configured
            ? 'Recommendations are built from what you have watched and are watching on AniList.'
            : 'AniList sign-in needs to be set up on the FoxOS server first.'
        }
        action={{ label: 'Open settings', onClick: onSettings }}
      />
    )
  }

  const shown = (recs ?? []).filter(FILTERS.find((f) => f.id === filter)!.test)

  return (
    <div className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              setFilter(f.id)
              setLimit(PAGE)
            }}
            className={cn(
              'h-8 rounded-lg px-3 text-[0.82rem] font-medium transition',
              filter === f.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-hover hover:text-fg',
            )}
          >
            {f.label}
          </button>
        ))}
        <Button
          className="ml-auto"
          disabled={!recs && !error}
          onClick={() => load(true)}
          title="Recompute from your current AniList list"
        >
          <RefreshCw size={14} className={!recs && !error ? 'animate-spin' : undefined} /> Refresh
        </Button>
      </div>
      {error && <p className="mb-3 text-[0.84rem] text-red-400">{error}</p>}
      {!recs && !error && (
        <div className="flex flex-col items-center gap-2 py-16 text-[0.84rem] text-faint">
          <Loader2 className="animate-spin" />
          Looking through your list
        </div>
      )}
      {recs && shown.length === 0 && (
        <EmptyState
          icon={<Sparkles size={28} />}
          title="No recommendations yet"
          hint={
            recs.length
              ? 'Nothing matches this filter.'
              : 'Watch, score or complete a few shows on AniList and check back.'
          }
        />
      )}
      <MediaGrid>
        {shown.slice(0, limit).map((r) => (
          <MediaTile
            key={r.media.id}
            media={r.media}
            onOpen={onOpen}
            footer={
              <span
                className="line-clamp-1"
                title={`Because you watched ${r.because.map((m) => titleOf(m, titleLanguage)).join(', ')}`}
              >
                Because you watched {titleOf(r.because[0], titleLanguage)}
                {r.because.length > 1 && ` +${r.because.length - 1}`}
              </span>
            }
          />
        ))}
      </MediaGrid>
      {shown.length > limit && (
        <div className="mt-5 flex justify-center">
          <Button onClick={() => setLimit(limit + PAGE)}>Show more</Button>
        </div>
      )}
    </div>
  )
}
