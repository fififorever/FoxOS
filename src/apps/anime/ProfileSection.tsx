import { useEffect, useState } from 'react'
import { ExternalLink, Loader2, Plus, UserRound } from 'lucide-react'
import { cn } from '@/lib/format'
import {
  saveEntry,
  STATUS_LABEL,
  titleOf,
  viewerLists,
  viewerProfile,
  type ListItem,
  type ListStatus,
  type ViewerProfile,
} from '@/os/anime/anilist'
import { useAniList, useAnimeSettings } from '@/os/anime/store'
import { notify } from '@/os/notifications/store'
import { EmptyState } from '@/shell/ui/controls'
import { safeHref } from '@/widgets/ui'
import { Cover, Pill } from './parts'

const ORDER: ListStatus[] = ['CURRENT', 'REPEATING', 'PLANNING', 'PAUSED', 'COMPLETED', 'DROPPED']

/** +1 episode, completing the show on its last episode. Optimistic; reverts on failure. */
export async function bumpProgress(item: ListItem, apply: (next: ListItem) => void) {
  const progress = item.progress + 1
  const done = item.media.episodes !== null && progress >= item.media.episodes && item.status !== 'REPEATING'
  const optimistic = { ...item, progress, status: done ? ('COMPLETED' as const) : item.status }
  apply(optimistic)
  try {
    const saved = await saveEntry(item.media.id, done ? { progress, status: 'COMPLETED' } : { progress })
    apply({ ...optimistic, ...saved })
    if (done)
      notify({
        title: 'Completed',
        message: `${titleOf(item.media, 'english')} moved to Completed.`,
        icon: 'anime',
        duration: 3000,
      })
  } catch (error) {
    apply(item)
    notify({ title: 'AniList', message: (error as Error).message, tone: 'error' })
  }
}

export function ProgressRow({
  item,
  onOpen,
  onBump,
}: {
  item: ListItem
  onOpen: (id: number) => void
  onBump: () => void
}) {
  const lang = useAnimeSettings().titleLanguage
  const total = item.media.episodes
  const aired = item.media.nextAiringEpisode ? item.media.nextAiringEpisode.episode - 1 : total
  const behind = aired !== null && aired !== undefined ? aired - item.progress : 0
  const canBump = item.status === 'CURRENT' || item.status === 'REPEATING' || item.status === 'PAUSED'
  return (
    <li className="flex items-center gap-3 rounded-xl p-2 ring-1 ring-line">
      <button
        type="button"
        onClick={() => onOpen(item.media.id)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <Cover src={item.media.coverImage.large} color={item.media.coverImage.color} className="h-14 w-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[0.88rem] font-medium hover:text-accent">{titleOf(item.media, lang)}</div>
          <div className="mt-1 flex items-center gap-2">
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-hover">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${total ? Math.min(100, (item.progress / total) * 100) : 0}%` }}
              />
            </div>
            <span className="text-[0.72rem] text-faint tabular-nums">
              {item.progress}
              {total ? ` / ${total}` : ''}
            </span>
            {canBump && behind > 0 && <Pill className="bg-accent/15 text-accent">{behind} to watch</Pill>}
            {item.score > 0 && <span className="text-[0.72rem] text-faint">★ {item.score}</span>}
          </div>
        </div>
      </button>
      {canBump && (
        <button
          type="button"
          disabled={total !== null && item.progress >= total}
          onClick={onBump}
          title="Watched one more episode"
          className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-hover px-2.5 text-[0.8rem] font-medium ring-1 ring-line hover:text-accent disabled:opacity-40"
        >
          <Plus size={13} /> 1
        </button>
      )}
    </li>
  )
}

export function ProfileSection({ onOpen, onSettings }: { onOpen: (id: number) => void; onSettings: () => void }) {
  const status = useAniList((s) => s.status)
  const [profile, setProfile] = useState<ViewerProfile | null>(null)
  const [items, setItems] = useState<ListItem[] | null>(null)
  const [tab, setTab] = useState<ListStatus>('CURRENT')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!status?.connected || !status.viewer) return
    let cancelled = false
    Promise.all([viewerProfile(), viewerLists(status.viewer.id)]).then(
      ([p, l]) => {
        if (cancelled) return
        setProfile(p)
        setItems(l)
      },
      (e: Error) => !cancelled && setError(e.message),
    )
    return () => {
      cancelled = true
    }
  }, [status?.connected, status?.viewer])

  if (!status)
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-faint" />
      </div>
    )
  if (!status.connected) {
    return (
      <EmptyState
        icon={<UserRound size={30} />}
        title="Connect your AniList account"
        hint={
          status.configured
            ? 'See your lists and stats, and update your progress from FoxOS.'
            : 'AniList sign-in needs to be set up on the FoxOS server first.'
        }
        action={{ label: 'Open settings', onClick: onSettings }}
      />
    )
  }
  if (error) return <EmptyState icon={<UserRound size={30} />} title="Could not load your AniList" hint={error} />
  if (!profile || !items)
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-faint" />
      </div>
    )

  const stats = profile.statistics.anime
  const counts = new Map(ORDER.map((s) => [s, items.filter((i) => i.status === s).length]))
  const shown = items.filter((i) => i.status === tab)
  const replace = (next: ListItem) => setItems((list) => list?.map((i) => (i.id === next.id ? next : i)) ?? null)

  return (
    <div>
      <div className="relative h-36 bg-hover">
        {profile.bannerImage && (
          <img src={profile.bannerImage} alt="" className="h-full w-full object-cover opacity-70" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-surface to-transparent" />
        <div className="absolute bottom-3 left-5 flex items-end gap-3">
          {profile.avatar.large && (
            <img src={profile.avatar.large} alt="" className="h-16 w-16 rounded-xl shadow-window" />
          )}
          <div>
            <h2 className="text-[1.15rem] font-semibold">{profile.name}</h2>
            <a
              href={safeHref(profile.siteUrl)}
              target="_blank"
              rel="noreferrer noopener"
              className="flex items-center gap-1 text-[0.76rem] text-faint hover:text-accent"
            >
              AniList profile <ExternalLink size={11} />
            </a>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-3xl p-5">
        <div className="grid grid-cols-4 gap-2">
          {[
            ['Anime', stats.count],
            ['Episodes', stats.episodesWatched],
            ['Days watched', (stats.minutesWatched / 1440).toFixed(1)],
            ['Mean score', stats.meanScore ? stats.meanScore.toFixed(1) : '-'],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-hover p-3">
              <div className="text-[0.72rem] text-faint">{label}</div>
              <div className="text-[1.15rem] font-semibold tabular-nums">{value}</div>
            </div>
          ))}
        </div>
        {stats.genres.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {stats.genres.map((g) => (
              <Pill key={g.genre}>
                {g.genre} <span className="text-faint">{g.count}</span>
              </Pill>
            ))}
          </div>
        )}

        <div className="mt-5 mb-3 flex flex-wrap gap-1">
          {ORDER.filter((s) => counts.get(s) || s === 'CURRENT').map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setTab(s)}
              className={cn(
                'h-8 rounded-lg px-3 text-[0.82rem] font-medium transition',
                tab === s ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-hover hover:text-fg',
              )}
            >
              {STATUS_LABEL[s]} <span className="text-faint">{counts.get(s)}</span>
            </button>
          ))}
        </div>
        <ul className="space-y-1.5">
          {shown.map((item) => (
            <ProgressRow key={item.id} item={item} onOpen={onOpen} onBump={() => void bumpProgress(item, replace)} />
          ))}
          {shown.length === 0 && <li className="text-[0.84rem] text-faint">Nothing here.</li>}
        </ul>
      </div>
    </div>
  )
}
