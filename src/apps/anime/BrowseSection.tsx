import { useEffect, useState } from 'react'
import { Loader2, SearchX } from 'lucide-react'
import { cn } from '@/lib/format'
import {
  currentSeason,
  FORMAT_LABEL,
  genreList,
  MEDIA_STATUS_LABEL,
  searchAnime,
  type MediaCard,
  type MediaFormat,
  type MediaStatus,
  type SearchFilters,
  type Season,
} from '@/os/anime/anilist'
import { useAnimeSettings } from '@/os/anime/store'
import { Button, EmptyState, Select } from '@/shell/ui/controls'
import { SearchField } from '@/shell/ui/personal'
import { MediaGrid, MediaTile } from './parts'

type Tab = 'season' | 'trending' | 'popular' | 'top'

const TABS: { id: Tab; label: string }[] = [
  { id: 'season', label: 'This season' },
  { id: 'trending', label: 'Trending' },
  { id: 'popular', label: 'Popular' },
  { id: 'top', label: 'Top rated' },
]

const SEASONS: Season[] = ['WINTER', 'SPRING', 'SUMMER', 'FALL']

export function BrowseSection({ onOpen }: { onOpen: (id: number) => void }) {
  const showAdult = useAnimeSettings().showAdult
  const now = currentSeason()
  const [tab, setTab] = useState<Tab>('season')
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [season, setSeason] = useState<Season>(now.season)
  const [year, setYear] = useState(now.year)
  const [format, setFormat] = useState<MediaFormat | ''>('')
  const [genre, setGenre] = useState('')
  const [status, setStatus] = useState<MediaStatus | ''>('')
  const [genres, setGenres] = useState<string[]>([])
  const [results, setResults] = useState<MediaCard[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => void genreList().then(setGenres, () => undefined), [])
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 400)
    return () => clearTimeout(timer)
  }, [search])

  const filters: SearchFilters = {
    search: debounced || undefined,
    format: format || undefined,
    genre: genre || undefined,
    status: status || undefined,
    isAdult: showAdult ? undefined : false,
    ...(debounced
      ? {}
      : tab === 'season'
        ? { season, seasonYear: year, sort: 'POPULARITY_DESC' as const }
        : {
            sort:
              tab === 'trending'
                ? ('TRENDING_DESC' as const)
                : tab === 'popular'
                  ? ('POPULARITY_DESC' as const)
                  : ('SCORE_DESC' as const),
          }),
  }
  const key = JSON.stringify(filters)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    searchAnime({ ...(JSON.parse(key) as SearchFilters), page: 1 })
      .then((r) => {
        if (cancelled) return
        setResults(r.media)
        setMore(r.hasNextPage)
        setPage(1)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [key])

  const loadMore = async () => {
    setLoading(true)
    try {
      const r = await searchAnime({ ...filters, page: page + 1 })
      setResults((list) => [...list, ...r.media.filter((m) => !list.some((x) => x.id === m.id))])
      setMore(r.hasNextPage)
      setPage(page + 1)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchField value={search} onChange={setSearch} placeholder="Search anime" className="min-w-56 flex-1" />
        <Select value={format} onChange={(e) => setFormat(e.target.value as MediaFormat | '')}>
          <option value="">Any format</option>
          {Object.entries(FORMAT_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <Select value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">Any genre</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value as MediaStatus | '')}>
          <option value="">Any status</option>
          {Object.entries(MEDIA_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </div>
      {!debounced && (
        <div className="mb-4 flex flex-wrap items-center gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'h-8 rounded-lg px-3 text-[0.82rem] font-medium transition',
                tab === t.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-hover hover:text-fg',
              )}
            >
              {t.label}
            </button>
          ))}
          {tab === 'season' && (
            <div className="ml-auto flex items-center gap-1.5">
              <Select value={season} onChange={(e) => setSeason(e.target.value as Season)}>
                {SEASONS.map((s) => (
                  <option key={s} value={s}>
                    {s[0] + s.slice(1).toLowerCase()}
                  </option>
                ))}
              </Select>
              <Select value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
                {Array.from({ length: 30 }, (_, i) => now.year + 1 - i).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      )}
      {error && <p className="mb-3 text-[0.84rem] text-red-400">{error}</p>}
      {!loading && !error && results.length === 0 && (
        <EmptyState icon={<SearchX size={28} />} title="No anime found" hint="Try fewer filters." />
      )}
      <MediaGrid>
        {results.map((m) => (
          <MediaTile key={m.id} media={m} onOpen={onOpen} />
        ))}
      </MediaGrid>
      <div className="mt-5 flex justify-center">
        {loading ? (
          <Loader2 className="animate-spin text-faint" />
        ) : (
          more && <Button onClick={() => void loadMore()}>Load more</Button>
        )}
      </div>
    </div>
  )
}
