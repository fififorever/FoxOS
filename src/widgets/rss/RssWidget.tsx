import { Rss } from 'lucide-react'
import { relativeDay, toDateString } from '@/lib/dates'
import { fetchFeed, serverAvailable, usePolled } from '@/os/widgets/api'
import type { WidgetProps } from '../types'
import { safeHref, WidgetHeader, WidgetMessage } from '../ui'
import { parseFeed, type FeedItem } from './parse'
import type { RssOptions } from '.'

async function loadFeeds(urls: string[]): Promise<{ items: FeedItem[]; failed: string[] }> {
  const results = await Promise.allSettled(urls.map(async (url) => parseFeed((await fetchFeed(url)).xml)))
  const failed = urls.filter((_, i) => results[i].status === 'rejected')
  if (failed.length === urls.length) throw (results[0] as PromiseRejectedResult).reason
  const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  return { items: items.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), failed }
}

export function RssWidget({ options }: WidgetProps<RssOptions>) {
  const feeds = options.feeds.map((f) => f.trim()).filter(Boolean)
  const { data, error } = usePolled(
    feeds.length && serverAvailable() ? `rss|${feeds.join('|')}` : null,
    () => loadFeeds(feeds),
    15 * 60_000,
  )

  if (!serverAvailable())
    return (
      <WidgetMessage
        icon={<Rss size={22} />}
        title="Needs the FoxOS server"
        hint="Feeds are fetched by the server, which isn't connected."
      />
    )
  if (!feeds.length)
    return <WidgetMessage icon={<Rss size={22} />} title="No feeds yet" hint="Add feed URLs in the widget settings." />
  if (!data)
    return <WidgetMessage title={error ? 'Could not load the feeds' : 'Loading...'} hint={error ?? undefined} />

  const items = data.items.slice(0, options.limit)
  return (
    <div className="flex h-full flex-col p-3">
      <WidgetHeader
        icon={<Rss size={14} />}
        title={options.title || 'Feeds'}
        right={data.failed.length ? `${data.failed.length} failed` : undefined}
      />
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-auto">
        {items.map((item, i) => {
          const href = safeHref(item.link)
          return (
            <li key={i}>
              <a
                href={href}
                target="_blank"
                rel="noreferrer noopener"
                className="block rounded-lg px-1.5 py-1 hover:bg-hover"
                title={feeds.length > 1 ? `${item.source}: ${item.title}` : item.title}
              >
                <div className="line-clamp-2 text-[0.8rem] leading-snug">{item.title}</div>
                {options.showDates && item.at && (
                  <div className="text-[0.68rem] text-faint">
                    {relativeDay(toDateString(item.at))}
                    {feeds.length > 1 && ` · ${item.source}`}
                  </div>
                )}
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
