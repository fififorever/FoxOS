import { Tv } from 'lucide-react'
import { cn } from '@/lib/format'
import { formatUntil, titleOf } from '@/os/anime/anilist'
import { useTrackedSchedule } from '@/os/anime/schedule'
import { useAnimeSettings } from '@/os/anime/store'
import { launchApp } from '@/os/launch'
import { useNow } from '@/lib/useNow'
import type { WidgetProps } from '../types'
import { WidgetHeader, WidgetMessage } from '../ui'
import type { AnimeAiringOptions } from '.'

export function AiringWidget({ options, size }: WidgetProps<AnimeAiringOptions>) {
  const now = useNow(30_000).getTime()
  const lang = useAnimeSettings().titleLanguage
  const { tracked, upcoming, recent, error, loading } = useTrackedSchedule(options.days)
  const openShow = (id: number) => launchApp('anime', { section: 'schedule', media: String(id) })

  if (!tracked.length)
    return (
      <WidgetMessage
        icon={<Tv size={22} />}
        title="No anime tracked"
        hint="Track shows in the Anime app."
        action={{ label: 'Open Anime', onClick: () => launchApp('anime', { section: 'browse' }) }}
      />
    )
  if (loading) return <WidgetMessage title="Loading schedule..." />
  if (error && !upcoming.length) return <WidgetMessage title="Schedule unavailable" hint={error} />

  const justAired = options.showRecent ? recent.filter((r) => now - r.airingAt * 1000 < 86_400_000) : []
  const big = size.w >= 3
  return (
    <div className="flex h-full flex-col p-3">
      <WidgetHeader
        icon={<Tv size={14} />}
        title="Airing soon"
        right={`${upcoming.length} this ${options.days === 7 ? 'week' : `${options.days}d`}`}
      />
      <ul className="min-h-0 flex-1 space-y-1 overflow-auto">
        {justAired.map((ep) => (
          <li key={`r-${ep.media.id}-${ep.episode}`}>
            <button
              type="button"
              onClick={() => openShow(ep.media.id)}
              className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-hover"
            >
              {big && (
                <img src={ep.media.coverImage.large ?? ''} alt="" className="h-9 w-6 shrink-0 rounded object-cover" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8rem]">{titleOf(ep.media, lang)}</span>
                <span className="block text-[0.68rem] text-faint">Episode {ep.episode}</span>
              </span>
              <span className="shrink-0 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[0.66rem] text-emerald-300">
                out
              </span>
            </button>
          </li>
        ))}
        {upcoming.map((ep) => {
          const soon = ep.airingAt * 1000 - now < 3 * 3600_000
          return (
            <li key={`${ep.media.id}-${ep.episode}`}>
              <button
                type="button"
                onClick={() => openShow(ep.media.id)}
                className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-hover"
              >
                {big && (
                  <img src={ep.media.coverImage.large ?? ''} alt="" className="h-9 w-6 shrink-0 rounded object-cover" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.8rem]">{titleOf(ep.media, lang)}</span>
                  <span className="block text-[0.68rem] text-faint">
                    Ep {ep.episode} ·{' '}
                    {new Date(ep.airingAt * 1000).toLocaleString(undefined, {
                      weekday: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </span>
                <span className={cn('shrink-0 text-[0.7rem] tabular-nums', soon ? 'text-accent' : 'text-faint')}>
                  {formatUntil(ep.airingAt - now / 1000)}
                </span>
              </button>
            </li>
          )
        })}
        {!upcoming.length && !justAired.length && (
          <li className="px-1 text-[0.78rem] text-faint">Nothing airs in the next {options.days} days.</li>
        )}
      </ul>
    </div>
  )
}
