import { useRecords } from '@/os/personal/recordStore'
import { usePolled } from '@/os/widgets/api'
import { scheduleFor, type AiredEpisode, type MediaCard } from './anilist'
import { trackedStore } from './store'

export type UpcomingEpisode = { media: MediaCard; episode: number; airingAt: number }

/**
 * Upcoming and recently aired episodes of the tracked shows. The app and the desktop widget
 * share one poll (same key), refreshed every 10 minutes.
 */
export function useTrackedSchedule(days = 7) {
  const tracked = useRecords(trackedStore)
  const ids = [...new Set(tracked.map((t) => t.mediaId))].sort((a, b) => a - b)
  const { data, error, loading, refresh } = usePolled(
    ids.length ? `anime-schedule|${ids.join(',')}` : null,
    () => scheduleFor(ids),
    10 * 60_000,
  )
  const horizon = Date.now() / 1000 + days * 86_400
  const upcoming: UpcomingEpisode[] = (data?.media ?? [])
    .flatMap((media) =>
      media.airingSchedule.nodes
        .filter((n) => n.airingAt <= horizon)
        .map((n) => ({ media, episode: n.episode, airingAt: n.airingAt })),
    )
    .filter((e) => e.airingAt * 1000 > Date.now() - 60_000)
    .sort((a, b) => a.airingAt - b.airingAt)
  const recent: AiredEpisode[] = data?.recent ?? []
  return {
    tracked,
    media: data?.media ?? [],
    upcoming,
    recent,
    error,
    loading: loading || (ids.length > 0 && !data && !error),
    refresh,
  }
}
