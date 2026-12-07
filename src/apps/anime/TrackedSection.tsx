import { useState } from 'react'
import { Plus, RefreshCw, Trash2, Tv } from 'lucide-react'
import { formatUntil } from '@/os/anime/anilist'
import { useTrackedSchedule } from '@/os/anime/schedule'
import { trackedStore, useAniList, useAnimeSettings } from '@/os/anime/store'
import { Button, EmptyState, IconButton, Switch } from '@/shell/ui/controls'
import { SearchField } from '@/shell/ui/personal'
import { Cover, Pill } from './parts'

export function TrackedSection({ onOpen, onBrowse }: { onOpen: (id: number) => void; onBrowse: () => void }) {
  const { tracked, media } = useTrackedSchedule()
  const settings = useAnimeSettings()
  const connected = useAniList((s) => s.status?.connected ?? false)
  const syncNow = useAniList((s) => s.syncNow)
  const [query, setQuery] = useState('')
  const [syncing, setSyncing] = useState(false)

  const shown = tracked
    .filter((t) => t.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.title.localeCompare(b.title))
  const syncedFrom = [settings.syncWatching && 'Watching', settings.syncPlanning && 'Planning']
    .filter(Boolean)
    .join(' and ')

  return (
    <div className="mx-auto max-w-3xl p-5">
      <div className="mb-4 flex items-center gap-2">
        <SearchField value={query} onChange={setQuery} placeholder="Filter tracked shows" className="flex-1" />
        {connected && syncedFrom && (
          <Button
            disabled={syncing}
            onClick={async () => {
              setSyncing(true)
              await syncNow()
              setSyncing(false)
            }}
            title={`Pull in your AniList ${syncedFrom} list now`}
          >
            <RefreshCw size={14} className={syncing ? 'animate-spin' : undefined} /> Sync
          </Button>
        )}
        <Button variant="primary" onClick={onBrowse}>
          <Plus size={14} /> Add shows
        </Button>
      </div>
      {!tracked.length && (
        <EmptyState
          icon={<Tv size={30} />}
          title="Nothing tracked yet"
          hint="Shows you track get new-episode alerts."
          action={{ label: 'Browse anime', onClick: onBrowse }}
        />
      )}
      <ul className="space-y-1.5">
        {shown.map((t) => {
          const m = media.find((x) => x.id === t.mediaId)
          const next = m?.nextAiringEpisode
          return (
            <li key={t.id} className="flex items-center gap-3 rounded-xl p-2 ring-1 ring-line">
              <button
                type="button"
                onClick={() => onOpen(t.mediaId)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <Cover src={t.coverUrl} className="h-14 w-10 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[0.88rem] font-medium hover:text-accent">{t.title}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[0.74rem] text-faint">
                    {t.source === 'sync' ? <Pill>from AniList</Pill> : <Pill>added by you</Pill>}
                    {next
                      ? `Ep ${next.episode} ${formatUntil(next.timeUntilAiring)}`
                      : m?.status === 'FINISHED'
                        ? 'Finished airing'
                        : m?.status === 'NOT_YET_RELEASED'
                          ? 'Not yet aired'
                          : ''}
                  </div>
                </div>
              </button>
              <label
                className="flex shrink-0 items-center gap-2 text-[0.78rem] text-muted"
                title="Alert me when a new episode airs"
              >
                Alerts
                <Switch
                  label={`Alerts for ${t.title}`}
                  checked={t.alerts}
                  onChange={(alerts) => trackedStore.update(t.id, { alerts })}
                />
              </label>
              <IconButton
                aria-label={`Stop tracking ${t.title}`}
                title={
                  t.source === 'sync'
                    ? 'Stop tracking. It comes back on the next sync while it is on your AniList list.'
                    : 'Stop tracking'
                }
                onClick={() => trackedStore.remove(t.id)}
              >
                <Trash2 size={14} />
              </IconButton>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
