import { CalendarClock, RefreshCw, Tv } from 'lucide-react'
import { cn } from '@/lib/format'
import { formatUntil, titleOf } from '@/os/anime/anilist'
import { useTrackedSchedule } from '@/os/anime/schedule'
import { useAnimeSettings } from '@/os/anime/store'
import { EmptyState, IconButton } from '@/shell/ui/controls'
import { SectionTitle } from '@/shell/ui/personal'
import { useNow } from '@/lib/useNow'
import { Cover } from './parts'

function dayLabel(seconds: number, now: Date) {
  const day = new Date(seconds * 1000)
  const diff = Math.round(
    (new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000,
  )
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  return day.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
}

function ago(seconds: number, now: number) {
  const mins = Math.round((now - seconds * 1000) / 60_000)
  return mins < 60 ? `${mins}m ago` : `${Math.round(mins / 60)}h ago`
}

export function ScheduleSection({ onOpen, onBrowse }: { onOpen: (id: number) => void; onBrowse: () => void }) {
  const now = useNow(30_000)
  const lang = useAnimeSettings().titleLanguage
  const { tracked, media, upcoming, recent, error, loading, refresh } = useTrackedSchedule()

  if (!tracked.length) {
    return (
      <EmptyState
        icon={<Tv size={30} />}
        title="Nothing tracked yet"
        hint="Track shows from Browse, or connect AniList to follow your Watching list."
        action={{ label: 'Browse anime', onClick: onBrowse }}
      />
    )
  }

  const groups = new Map<string, typeof upcoming>()
  for (const ep of upcoming) {
    const label = dayLabel(ep.airingAt, now)
    groups.set(label, [...(groups.get(label) ?? []), ep])
  }
  const quiet = media.filter((m) => !upcoming.some((u) => u.media.id === m.id))

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[1.05rem] font-semibold">This week</h2>
          <p className="text-[0.78rem] text-faint">
            {upcoming.length} upcoming episode{upcoming.length === 1 ? '' : 's'} from {tracked.length} tracked show
            {tracked.length === 1 ? '' : 's'}
          </p>
        </div>
        <IconButton aria-label="Refresh" title="Refresh" onClick={refresh}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : undefined} />
        </IconButton>
      </div>
      {error && <p className="text-[0.82rem] text-red-400">{error}</p>}

      {recent.length > 0 && (
        <section>
          <SectionTitle>Recently aired</SectionTitle>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {recent.slice(0, 12).map((ep) => (
              <button
                key={`${ep.media.id}-${ep.episode}`}
                type="button"
                onClick={() => onOpen(ep.media.id)}
                className="w-28 shrink-0 text-left"
              >
                <Cover
                  src={ep.media.coverImage.large}
                  color={ep.media.coverImage.color}
                  className="aspect-[2/3] w-full"
                />
                <div className="mt-1 line-clamp-1 text-[0.76rem] font-medium">{titleOf(ep.media, lang)}</div>
                <div className="text-[0.7rem] text-faint">
                  Ep {ep.episode} · {ago(ep.airingAt, now.getTime())}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {[...groups].map(([label, eps]) => (
        <section key={label}>
          <SectionTitle>{label}</SectionTitle>
          <div className="space-y-1.5">
            {eps.map((ep) => {
              const soon = ep.airingAt * 1000 - now.getTime() < 3 * 3600_000
              return (
                <button
                  key={`${ep.media.id}-${ep.episode}`}
                  type="button"
                  onClick={() => onOpen(ep.media.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl p-2 text-left ring-1 ring-line transition hover:bg-hover',
                    soon && 'ring-accent/40',
                  )}
                >
                  <Cover
                    src={ep.media.coverImage.large}
                    color={ep.media.coverImage.color}
                    className="h-14 w-10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[0.88rem] font-medium">{titleOf(ep.media, lang)}</div>
                    <div className="text-[0.76rem] text-faint">
                      Episode {ep.episode}
                      {ep.media.episodes ? ` of ${ep.media.episodes}` : ''} ·{' '}
                      {new Date(ep.airingAt * 1000).toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[0.74rem] tabular-nums',
                      soon ? 'bg-accent/15 text-accent' : 'bg-hover text-muted',
                    )}
                  >
                    {formatUntil(ep.airingAt - now.getTime() / 1000)}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
      {!loading && upcoming.length === 0 && (
        <p className="flex items-center gap-2 text-[0.84rem] text-faint">
          <CalendarClock size={15} /> No tracked episodes air in the next 7 days.
        </p>
      )}

      {quiet.length > 0 && (
        <section>
          <SectionTitle>Not airing this week</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {quiet.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpen(m.id)}
                className="rounded-full bg-hover px-2.5 py-1 text-[0.76rem] text-muted hover:text-fg"
              >
                {titleOf(m, lang)}
                <span className="ml-1 text-faint">
                  {m.status === 'FINISHED'
                    ? '· finished'
                    : m.status === 'NOT_YET_RELEASED'
                      ? '· not yet aired'
                      : m.nextAiringEpisode
                        ? `· ep ${m.nextAiringEpisode.episode} ${formatUntil(m.nextAiringEpisode.timeUntilAiring)}`
                        : ''}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
