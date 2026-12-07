import { ANILIST_GRAPHQL, type TitleLanguage } from '@shared/anime'
import { apiRequest } from '@/os/api'
import { serverAvailable } from '@/os/widgets/api'

/**
 * AniList GraphQL. With the FoxOS server, requests go through /api/anime/graphql so they can be
 * signed in as the user without the token ever reaching the browser. In local browser mode they
 * go straight to AniList (public data only).
 */
export async function anilist<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (serverAvailable())
    return (await apiRequest<{ data: T }>('/anime/graphql', { method: 'POST', json: { query, variables } })).data
  const response = await fetch(ANILIST_GRAPHQL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (response.status === 429)
    throw new Error(`AniList's rate limit was hit. Try again in ${response.headers.get('retry-after') ?? 60} seconds.`)
  const body = (await response.json().catch(() => null)) as { data: T | null; errors?: { message: string }[] } | null
  if (!response.ok || !body?.data)
    throw new Error(body?.errors?.map((e) => e.message).join('; ') || `AniList answered ${response.status}.`)
  return body.data
}

// ---- shapes ---------------------------------------------------------------------------

export type Title = { romaji: string | null; english: string | null; native: string | null }
export type NextEpisode = { episode: number; airingAt: number; timeUntilAiring: number }
export type ListStatus = 'CURRENT' | 'PLANNING' | 'COMPLETED' | 'DROPPED' | 'PAUSED' | 'REPEATING'
export type MediaFormat = 'TV' | 'TV_SHORT' | 'MOVIE' | 'SPECIAL' | 'OVA' | 'ONA' | 'MUSIC'
export type MediaStatus = 'FINISHED' | 'RELEASING' | 'NOT_YET_RELEASED' | 'CANCELLED' | 'HIATUS'
export type Season = 'WINTER' | 'SPRING' | 'SUMMER' | 'FALL'

export type MediaCard = {
  id: number
  title: Title
  coverImage: { large: string | null; color: string | null }
  format: MediaFormat | null
  status: MediaStatus | null
  episodes: number | null
  season: Season | null
  seasonYear: number | null
  averageScore: number | null
  genres: string[]
  isAdult: boolean
  siteUrl: string
  nextAiringEpisode: NextEpisode | null
}

export type ListEntry = { id: number; status: ListStatus; progress: number; score: number; updatedAt: number }

export type MediaDetail = MediaCard & {
  bannerImage: string | null
  description: string | null
  duration: number | null
  source: string | null
  startDate: { year: number | null; month: number | null; day: number | null }
  studios: { nodes: { name: string }[] }
  externalLinks: { site: string; url: string; type: string | null }[]
  mediaListEntry: ListEntry | null
}

export const CARD = `id title { romaji english native } coverImage { large color } format status episodes season seasonYear averageScore genres isAdult siteUrl nextAiringEpisode { episode airingAt timeUntilAiring }`
const ENTRY = `id status progress score(format: POINT_10) updatedAt`

// ---- browse ---------------------------------------------------------------------------

export type SearchFilters = {
  search?: string
  season?: Season
  seasonYear?: number
  format?: MediaFormat
  genre?: string
  status?: MediaStatus
  sort?: 'TRENDING_DESC' | 'POPULARITY_DESC' | 'SCORE_DESC' | 'SEARCH_MATCH' | 'START_DATE_DESC'
  isAdult?: boolean
  page?: number
}

export async function searchAnime(filters: SearchFilters): Promise<{ media: MediaCard[]; hasNextPage: boolean }> {
  const { sort, ...rest } = filters
  const variables = Object.fromEntries(
    Object.entries({
      ...rest,
      sort: [sort ?? (filters.search ? 'SEARCH_MATCH' : 'POPULARITY_DESC')],
      isAdult: filters.isAdult ?? false,
    }).filter(([, v]) => v !== undefined && v !== ''),
  )
  const data = await anilist<{ Page: { pageInfo: { hasNextPage: boolean }; media: MediaCard[] } }>(
    `query ($page: Int, $search: String, $season: MediaSeason, $seasonYear: Int, $format: MediaFormat, $genre: String, $status: MediaStatus, $sort: [MediaSort], $isAdult: Boolean) {
      Page(page: $page, perPage: 30) {
        pageInfo { hasNextPage }
        media(type: ANIME, search: $search, season: $season, seasonYear: $seasonYear, format: $format, genre: $genre, status: $status, sort: $sort, isAdult: $isAdult) { ${CARD} }
      }
    }`,
    variables,
  )
  return { media: data.Page.media, hasNextPage: data.Page.pageInfo.hasNextPage }
}

export const mediaDetail = async (id: number) =>
  (
    await anilist<{ Media: MediaDetail }>(
      `query ($id: Int) { Media(id: $id, type: ANIME) { ${CARD} bannerImage description(asHtml: false) duration source startDate { year month day } studios(isMain: true) { nodes { name } } externalLinks { site url type } mediaListEntry { ${ENTRY} } } }`,
      { id },
    )
  ).Media

let genres: Promise<string[]> | null = null
export function genreList(): Promise<string[]> {
  genres ??= anilist<{ GenreCollection: string[] }>(`query { GenreCollection }`).then((d) =>
    d.GenreCollection.filter((g) => g !== 'Hentai'),
  )
  genres.catch(() => (genres = null))
  return genres
}

/** The current anime season, by AniList's month boundaries. */
export function currentSeason(now = new Date()): { season: Season; year: number } {
  const m = now.getMonth()
  return { season: m < 3 ? 'WINTER' : m < 6 ? 'SPRING' : m < 9 ? 'SUMMER' : 'FALL', year: now.getFullYear() }
}

// ---- schedule -------------------------------------------------------------------------

export type ScheduledMedia = MediaCard & { airingSchedule: { nodes: { episode: number; airingAt: number }[] } }
export type AiredEpisode = { episode: number; airingAt: number; media: MediaCard }

/** Upcoming episodes (next few per show) and what aired in the last `recentHours`, for tracked shows. */
export async function scheduleFor(
  ids: number[],
  recentHours = 48,
): Promise<{ media: ScheduledMedia[]; recent: AiredEpisode[] }> {
  const media: ScheduledMedia[] = []
  const recent: AiredEpisode[] = []
  const now = Math.floor(Date.now() / 1000)
  for (let i = 0; i < ids.length; i += 50) {
    const data = await anilist<{ upcoming: { media: ScheduledMedia[] }; aired: { airingSchedules: AiredEpisode[] } }>(
      `query ($ids: [Int], $from: Int, $to: Int) {
        upcoming: Page(perPage: 50) { media(id_in: $ids, type: ANIME) { ${CARD} airingSchedule(notYetAired: true, perPage: 8) { nodes { episode airingAt } } } }
        aired: Page(perPage: 50) { airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME_DESC) { episode airingAt media { ${CARD} } } }
      }`,
      { ids: ids.slice(i, i + 50), from: now - recentHours * 3600, to: now + 1 },
    )
    media.push(...data.upcoming.media)
    recent.push(...data.aired.airingSchedules)
  }
  return { media, recent: recent.sort((a, b) => b.airingAt - a.airingAt) }
}

// ---- the signed-in user ---------------------------------------------------------------

export type ViewerProfile = {
  id: number
  name: string
  siteUrl: string
  avatar: { large: string | null }
  bannerImage: string | null
  statistics: {
    anime: {
      count: number
      episodesWatched: number
      minutesWatched: number
      meanScore: number
      genres: { genre: string; count: number }[]
    }
  }
}

export const viewerProfile = async () =>
  (
    await anilist<{ Viewer: ViewerProfile }>(
      `query { Viewer { id name siteUrl avatar { large } bannerImage statistics { anime { count episodesWatched minutesWatched meanScore genres(limit: 6, sort: COUNT_DESC) { genre count } } } } }`,
    )
  ).Viewer

export type ListItem = ListEntry & { media: MediaCard }

export async function viewerLists(userId: number): Promise<ListItem[]> {
  const data = await anilist<{ MediaListCollection: { lists: { entries: ListItem[] }[] } }>(
    `query ($userId: Int) { MediaListCollection(userId: $userId, type: ANIME) { lists { entries { ${ENTRY} media { ${CARD} } } } } }`,
    { userId },
  )
  // Custom lists repeat entries from the status lists.
  const byId = new Map<number, ListItem>()
  for (const list of data.MediaListCollection.lists) for (const entry of list.entries) byId.set(entry.id, entry)
  return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Creates or updates the user's list entry. Score is 0-10 regardless of the user's AniList score format. */
export async function saveEntry(
  mediaId: number,
  change: { status?: ListStatus; progress?: number; score?: number },
): Promise<ListEntry> {
  const variables: Record<string, unknown> = { mediaId, status: change.status, progress: change.progress }
  if (change.score !== undefined) variables.scoreRaw = Math.round(change.score * 10)
  const data = await anilist<{ SaveMediaListEntry: ListEntry }>(
    `mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $scoreRaw: Int) { SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress, scoreRaw: $scoreRaw) { ${ENTRY} } }`,
    Object.fromEntries(Object.entries(variables).filter(([, v]) => v !== undefined)),
  )
  return data.SaveMediaListEntry
}

export const deleteEntry = (entryId: number) =>
  anilist<unknown>(`mutation ($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }`, { id: entryId })

// ---- formatting -----------------------------------------------------------------------

export const titleOf = (media: { title: Title }, lang: TitleLanguage) =>
  media.title[lang] || media.title.english || media.title.romaji || media.title.native || 'Untitled'

/** AniList descriptions carry a little HTML (<br>, <i>); keep the text only, never inject it. */
export function cleanDescription(text: string | null): string {
  if (!text) return ''
  const withBreaks = text.replace(/<br\s*\/?>/gi, '\n')
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html')
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** "in 2d 4h", "in 35m", "now". */
export function formatUntil(seconds: number): string {
  if (seconds <= 60) return 'now'
  const d = Math.floor(seconds / 86_400)
  const h = Math.floor((seconds % 86_400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return `in ${d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`}`
}

export const STATUS_LABEL: Record<ListStatus, string> = {
  CURRENT: 'Watching',
  REPEATING: 'Rewatching',
  PLANNING: 'Planning',
  COMPLETED: 'Completed',
  PAUSED: 'Paused',
  DROPPED: 'Dropped',
}

export const FORMAT_LABEL: Record<MediaFormat, string> = {
  TV: 'TV',
  TV_SHORT: 'TV short',
  MOVIE: 'Movie',
  SPECIAL: 'Special',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'Music',
}

export const MEDIA_STATUS_LABEL: Record<MediaStatus, string> = {
  FINISHED: 'Finished',
  RELEASING: 'Airing',
  NOT_YET_RELEASED: 'Not yet aired',
  CANCELLED: 'Cancelled',
  HIATUS: 'On hiatus',
}
