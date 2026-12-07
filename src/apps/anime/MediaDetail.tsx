import { useEffect, useState } from 'react'
import { ExternalLink, Loader2, Minus, Plus, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/format'
import {
  cleanDescription,
  deleteEntry,
  FORMAT_LABEL,
  formatUntil,
  MEDIA_STATUS_LABEL,
  mediaDetail,
  saveEntry,
  STATUS_LABEL,
  titleOf,
  type ListEntry,
  type ListStatus,
  type MediaDetail as Detail,
} from '@/os/anime/anilist'
import { trackedStore, useAniList, useAnimeSettings } from '@/os/anime/store'
import { notify } from '@/os/notifications/store'
import { Button, IconButton, Select, Switch } from '@/shell/ui/controls'
import { safeHref } from '@/widgets/ui'
import { Cover, Pill, TrackButton, useIsTracked } from './parts'

const SEASON_LABEL = { WINTER: 'Winter', SPRING: 'Spring', SUMMER: 'Summer', FALL: 'Fall' } as const

function ListEditor({ media, onChange }: { media: Detail; onChange: (entry: ListEntry | null) => void }) {
  const entry = media.mediaListEntry
  const [busy, setBusy] = useState(false)

  const save = async (change: { status?: ListStatus; progress?: number; score?: number }) => {
    setBusy(true)
    try {
      // Reaching the last episode completes the show, as AniList's own site does.
      const done =
        change.progress !== undefined &&
        media.episodes !== null &&
        change.progress >= media.episodes &&
        entry?.status !== 'REPEATING'
      onChange(await saveEntry(media.id, done ? { ...change, status: 'COMPLETED' } : change))
    } catch (error) {
      notify({ title: 'AniList', message: (error as Error).message, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  if (!entry) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void save({ status: 'CURRENT', progress: 0 })}>
          Add to Watching
        </Button>
        <Button disabled={busy} onClick={() => void save({ status: 'PLANNING' })}>
          Add to Planning
        </Button>
      </div>
    )
  }
  const max = media.episodes ?? media.nextAiringEpisode?.episode ?? Infinity
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
      <Select
        value={entry.status}
        disabled={busy}
        onChange={(e) => void save({ status: e.target.value as ListStatus })}
      >
        {Object.entries(STATUS_LABEL).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <div className="flex items-center gap-1">
        <span className="mr-1 text-[0.8rem] text-muted">Episode</span>
        <IconButton
          aria-label="One episode less"
          disabled={busy || entry.progress <= 0}
          onClick={() => void save({ progress: entry.progress - 1 })}
        >
          <Minus size={14} />
        </IconButton>
        <span className="min-w-12 text-center text-[0.86rem] tabular-nums">
          {entry.progress}
          {media.episodes ? ` / ${media.episodes}` : ''}
        </span>
        <IconButton
          aria-label="One episode more"
          disabled={busy || entry.progress >= max}
          onClick={() => void save({ progress: entry.progress + 1 })}
        >
          <Plus size={14} />
        </IconButton>
      </div>
      <label className="flex items-center gap-1.5 text-[0.8rem] text-muted">
        Score
        <Select
          value={String(Math.round(entry.score))}
          disabled={busy}
          onChange={(e) => void save({ score: Number(e.target.value) })}
        >
          <option value="0">-</option>
          {Array.from({ length: 10 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </Select>
      </label>
      {busy && <Loader2 size={15} className="animate-spin text-faint" />}
      <Button
        variant="ghost"
        className="ml-auto text-red-400"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await deleteEntry(entry.id)
            onChange(null)
          } finally {
            setBusy(false)
          }
        }}
      >
        <Trash2 size={14} /> Remove from list
      </Button>
    </div>
  )
}

/** Everything about one show, over the current section. */
export function MediaDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const lang = useAnimeSettings().titleLanguage
  const connected = useAniList((s) => s.status?.connected ?? false)
  const tracked = useIsTracked(id)
  const [media, setMedia] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setMedia(null)
    setError(null)
    mediaDetail(id).then(
      (m) => !cancelled && setMedia(m),
      (e: Error) => !cancelled && setError(e.message),
    )
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const streaming = media?.externalLinks.filter((l) => l.type === 'STREAMING' && safeHref(l.url)) ?? []
  const date = media?.startDate.year
    ? new Date(media.startDate.year, (media.startDate.month ?? 1) - 1, media.startDate.day ?? 1)
    : null

  return (
    <div className="absolute inset-0 z-10 flex flex-col overflow-hidden bg-surface">
      <div
        className="relative h-40 shrink-0 bg-hover"
        style={media?.coverImage.color ? { backgroundColor: media.coverImage.color } : undefined}
      >
        {media?.bannerImage && <img src={media.bannerImage} alt="" className="h-full w-full object-cover opacity-70" />}
        <div className="absolute inset-0 bg-gradient-to-t from-surface to-transparent" />
        <IconButton
          aria-label="Close details"
          title="Close (Esc)"
          className="absolute top-3 right-3 bg-black/50 text-white hover:bg-black/70"
          onClick={onClose}
        >
          <X size={16} />
        </IconButton>
      </div>
      {!media ? (
        <div className="flex flex-1 items-center justify-center text-[0.86rem] text-faint">
          {error ?? <Loader2 className="animate-spin" />}
        </div>
      ) : (
        <div className="-mt-20 min-h-0 flex-1 overflow-y-auto px-6 pb-6 @max-2xl/app:px-4">
          <div className="relative flex gap-5">
            <Cover
              src={media.coverImage.large}
              color={media.coverImage.color}
              className="aspect-[2/3] w-36 shrink-0 shadow-window @max-2xl/app:w-24"
            />
            <div className="min-w-0 flex-1 pt-20">
              <h2 className="text-[1.25rem] leading-tight font-semibold @max-2xl/app:text-[1.08rem]">
                {titleOf(media, lang)}
              </h2>
              {media.title.native && <div className="text-[0.82rem] text-faint">{media.title.native}</div>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {media.format && <Pill>{FORMAT_LABEL[media.format]}</Pill>}
                {media.status && (
                  <Pill className={media.status === 'RELEASING' ? 'bg-emerald-400/15 text-emerald-300' : undefined}>
                    {MEDIA_STATUS_LABEL[media.status]}
                  </Pill>
                )}
                {media.episodes && (
                  <Pill>
                    {media.episodes} episode{media.episodes === 1 ? '' : 's'}
                  </Pill>
                )}
                {media.duration && <Pill>{media.duration} min</Pill>}
                {media.season && media.seasonYear && (
                  <Pill>
                    {SEASON_LABEL[media.season]} {media.seasonYear}
                  </Pill>
                )}
                {!media.season && date && (
                  <Pill>{date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</Pill>
                )}
                {media.averageScore && <Pill>{media.averageScore}%</Pill>}
                {media.studios.nodes[0] && <Pill>{media.studios.nodes[0].name}</Pill>}
              </div>
              {media.nextAiringEpisode && (
                <div className="mt-2 text-[0.84rem] text-accent">
                  Episode {media.nextAiringEpisode.episode} airs {formatUntil(media.nextAiringEpisode.timeUntilAiring)}{' '}
                  (
                  {new Date(media.nextAiringEpisode.airingAt * 1000).toLocaleString(undefined, {
                    weekday: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  )
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <TrackButton media={media} />
            {tracked && (
              <label className="flex items-center gap-2 text-[0.82rem] text-muted">
                <Switch
                  label="New-episode alerts"
                  checked={tracked.alerts}
                  onChange={(alerts) => trackedStore.update(tracked.id, { alerts })}
                />
                Alerts
              </label>
            )}
            <a
              href={safeHref(media.siteUrl)}
              target="_blank"
              rel="noreferrer noopener"
              className="ml-auto flex items-center gap-1 text-[0.8rem] text-faint hover:text-accent"
            >
              AniList <ExternalLink size={12} />
            </a>
          </div>

          {connected && (
            <section className="mt-4 rounded-xl border border-line p-3">
              <h3 className="mb-2 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Your list</h3>
              <ListEditor media={media} onChange={(entry) => setMedia({ ...media, mediaListEntry: entry })} />
            </section>
          )}

          {media.genres.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {media.genres.map((g) => (
                <Pill key={g} className="bg-accent/10 text-accent">
                  {g}
                </Pill>
              ))}
            </div>
          )}
          {media.description && (
            <p className="selectable mt-4 text-[0.86rem] leading-relaxed whitespace-pre-line text-muted">
              {cleanDescription(media.description)}
            </p>
          )}

          {streaming.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-2 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Watch</h3>
              <div className="flex flex-wrap gap-2">
                {streaming.map((link) => (
                  <a
                    key={link.url}
                    href={safeHref(link.url)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={cn(
                      'flex items-center gap-1.5 rounded-lg bg-hover px-3 py-1.5 text-[0.82rem] ring-1 ring-line hover:text-accent',
                    )}
                  >
                    {link.site} <ExternalLink size={12} />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
