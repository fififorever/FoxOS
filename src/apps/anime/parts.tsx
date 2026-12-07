import { useState, type ReactNode } from 'react'
import { BellRing, Check, Plus, Tv } from 'lucide-react'
import { cn } from '@/lib/format'
import { FORMAT_LABEL, formatUntil, titleOf, type MediaCard } from '@/os/anime/anilist'
import { track, trackedStore, untrack, useAnimeSettings } from '@/os/anime/store'
import { useRecords } from '@/os/personal/recordStore'
import { trackedId } from '@shared/anime'

/** Poster image with the show's AniList color as a placeholder while it loads. */
export function Cover({
  src,
  color,
  className,
  alt = '',
}: {
  src: string | null | undefined
  color?: string | null
  className?: string
  alt?: string
}) {
  const [failed, setFailed] = useState(false)
  return (
    <div
      className={cn('relative overflow-hidden rounded-lg bg-hover', className)}
      style={color ? { backgroundColor: color } : undefined}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Tv className="absolute inset-0 m-auto text-white/50" size={22} />
      )}
    </div>
  )
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-hover px-2 py-0.5 text-[0.7rem] text-muted',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function useIsTracked(mediaId: number) {
  const tracked = useRecords(trackedStore)
  return tracked.find((t) => t.id === trackedId(mediaId))
}

/** Opt a show in or out of release tracking. */
export function TrackButton({ media, compact }: { media: MediaCard; compact?: boolean }) {
  const tracked = useIsTracked(media.id)
  const airing = media.status === 'RELEASING' || media.status === 'NOT_YET_RELEASED'
  return (
    <button
      type="button"
      title={tracked ? 'Stop tracking new episodes' : airing ? 'Track new episodes' : 'Track (this show is not airing)'}
      onClick={(e) => {
        e.stopPropagation()
        if (tracked) untrack(media.id)
        else track(media)
      }}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition',
        compact ? 'h-7 w-7' : 'h-8 px-3 text-[0.82rem]',
        tracked
          ? 'bg-accent text-accent-fg hover:brightness-110'
          : 'bg-black/50 text-white ring-1 ring-white/20 backdrop-blur hover:bg-black/70',
      )}
    >
      {tracked ? <Check size={14} /> : <Plus size={14} />}
      {!compact && (tracked ? 'Tracking' : 'Track')}
    </button>
  )
}

/** Poster card used by Browse and the profile grids. */
export function MediaTile({
  media,
  onOpen,
  footer,
}: {
  media: MediaCard
  onOpen: (id: number) => void
  footer?: ReactNode
}) {
  const lang = useAnimeSettings().titleLanguage
  const tracked = useIsTracked(media.id)
  const next = media.nextAiringEpisode
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(media.id)}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(media.id)}
      className="group cursor-pointer text-left"
    >
      <div className="relative">
        <Cover
          src={media.coverImage.large}
          color={media.coverImage.color}
          className="aspect-[2/3] w-full transition group-hover:brightness-110"
        />
        <div className="absolute top-1.5 right-1.5 opacity-0 transition group-hover:opacity-100 has-[button[title^=Stop]]:opacity-100 [@media(hover:none)]:opacity-100">
          <TrackButton media={media} compact />
        </div>
        {tracked?.alerts && (
          <span
            className="absolute top-1.5 left-1.5 rounded-md bg-black/60 p-1 text-accent"
            title="New-episode alerts on"
          >
            <BellRing size={12} />
          </span>
        )}
        {next && (
          <span className="absolute right-1.5 bottom-1.5 left-1.5 truncate rounded-md bg-black/70 px-1.5 py-0.5 text-[0.68rem] text-white">
            Ep {next.episode} {formatUntil(next.timeUntilAiring)}
          </span>
        )}
      </div>
      <div className="mt-1.5 line-clamp-2 text-[0.8rem] leading-snug font-medium">{titleOf(media, lang)}</div>
      <div className="mt-0.5 text-[0.7rem] text-faint">
        {footer ??
          [
            media.format && FORMAT_LABEL[media.format],
            media.episodes && media.episodes > 1 && `${media.episodes} eps`,
            media.averageScore && `${media.averageScore}%`,
          ]
            .filter(Boolean)
            .join(' · ')}
      </div>
    </div>
  )
}

export function MediaGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))' }}>
      {children}
    </div>
  )
}
