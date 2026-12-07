import { useEffect, useState } from 'react'
import { MonitorPlay, Plus } from 'lucide-react'
import { titleOf, viewerLists, type ListItem } from '@/os/anime/anilist'
import { useAniList, useAnimeSettings } from '@/os/anime/store'
import { launchApp } from '@/os/launch'
import { serverAvailable, usePolled } from '@/os/widgets/api'
import { bumpProgress } from '@/apps/anime/ProfileSection'
import type { WidgetProps } from '../types'
import { WidgetHeader, WidgetMessage } from '../ui'
import type { AnimeWatchingOptions } from '.'

const aired = (item: ListItem) =>
  item.media.nextAiringEpisode ? item.media.nextAiringEpisode.episode - 1 : (item.media.episodes ?? item.progress)

export function WatchingWidget({ options, size }: WidgetProps<AnimeWatchingOptions>) {
  const status = useAniList((s) => s.status)
  const lang = useAnimeSettings().titleLanguage
  useEffect(() => void (!status && useAniList.getState().load()), [status])
  const viewerId = status?.connected ? status.viewer?.id : undefined
  const { data, error, refresh } = usePolled(
    viewerId ? `anime-lists|${viewerId}` : null,
    () => viewerLists(viewerId!),
    10 * 60_000,
  )
  // Optimistic +1s, layered over the polled list until the next refresh.
  const [local, setLocal] = useState(new Map<number, ListItem>())

  if (!serverAvailable()) return <WidgetMessage icon={<MonitorPlay size={22} />} title="Needs the FoxOS server" />
  if (!status) return <WidgetMessage title="Loading..." />
  if (!status.connected)
    return (
      <WidgetMessage
        icon={<MonitorPlay size={22} />}
        title="AniList not connected"
        action={{ label: 'Connect', onClick: () => launchApp('anime', { section: 'settings' }) }}
      />
    )
  if (!data)
    return <WidgetMessage title={error ? 'Could not load your list' : 'Loading...'} hint={error ?? undefined} />

  const items = data
    .map((i) => local.get(i.id) ?? i)
    .filter((i) => i.status === 'CURRENT' || i.status === 'REPEATING')
    .filter((i) => !options.onlyBehind || aired(i) > i.progress)
  const apply = (next: ListItem) => {
    setLocal((m) => new Map(m).set(next.id, next))
    if (next.status === 'COMPLETED') refresh()
  }

  return (
    <div className="flex h-full flex-col p-3">
      <WidgetHeader icon={<MonitorPlay size={14} />} title="Watching" right={String(items.length)} />
      <ul className="min-h-0 flex-1 space-y-1 overflow-auto">
        {items.map((item) => {
          const behind = aired(item) - item.progress
          return (
            <li key={item.id} className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-hover">
              {size.w >= 3 && (
                <img src={item.media.coverImage.large ?? ''} alt="" className="h-9 w-6 shrink-0 rounded object-cover" />
              )}
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => launchApp('anime', { section: 'profile', media: String(item.media.id) })}
              >
                <span className="block truncate text-[0.8rem]">{titleOf(item.media, lang)}</span>
                <span className="block text-[0.68rem] text-faint tabular-nums">
                  {item.progress}
                  {item.media.episodes ? ` / ${item.media.episodes}` : ''}
                  {behind > 0 && <span className="text-accent"> · {behind} new</span>}
                </span>
              </button>
              <button
                type="button"
                title="Watched one more episode"
                disabled={item.media.episodes !== null && item.progress >= item.media.episodes}
                onClick={() => void bumpProgress(item, apply)}
                className="flex h-7 shrink-0 items-center gap-0.5 rounded-md bg-hover px-1.5 text-[0.74rem] ring-1 ring-line hover:text-accent disabled:opacity-40"
              >
                <Plus size={12} />1
              </button>
            </li>
          )
        })}
        {!items.length && (
          <li className="px-1 text-[0.78rem] text-faint">
            {options.onlyBehind ? 'All caught up.' : 'Nothing on your Watching list.'}
          </li>
        )}
      </ul>
    </div>
  )
}
