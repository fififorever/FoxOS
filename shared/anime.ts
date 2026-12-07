/** Anime app: release tracking and AniList. Shared by the browser and the API server. */

/** A show the user opted into (collection `animetracked`, id `al-<mediaId>`). */
export type TrackedAnime = {
  id: string
  created: number
  modified: number
  mediaId: number
  title: string
  coverUrl: string | null
  /** New-episode alerts for this show. */
  alerts: boolean
  /** `sync` records come from the AniList lists and leave when the show leaves the list. */
  source: 'manual' | 'sync'
}

export const trackedId = (mediaId: number) => `al-${mediaId}`

export type TitleLanguage = 'romaji' | 'english' | 'native'

/** kv `anime.settings`. Read by the worker too. */
export type AnimeSettings = {
  /** Track everything on the AniList Watching (and Rewatching) list. */
  syncWatching: boolean
  syncPlanning: boolean
  /** Whether synced shows start with alerts on. */
  syncAlerts: boolean
  alertFoxOS: boolean
  alertDiscord: boolean
  titleLanguage: TitleLanguage
  showAdult: boolean
}

export const ANIME_SETTINGS_KEY = 'anime.settings'
export const ANIME_WORKER_KEY = 'anime.worker'

export const defaultAnimeSettings = (): AnimeSettings => ({
  syncWatching: true,
  syncPlanning: false,
  syncAlerts: true,
  alertFoxOS: true,
  alertDiscord: true,
  titleLanguage: 'english',
  showAdult: false,
})

/** kv `anime.worker`. Worker-owned. */
export type AnimeWorkerState = {
  /** Episodes airing at or before this instant have been announced. */
  checkedUntil: number | null
  lastSyncAt: number | null
  lastSyncError: string | null
}

export type AniListViewer = { id: number; name: string; avatar: string | null; siteUrl: string }

export type AnimeStatus = {
  /** The server has an AniList API client (ANILIST_CLIENT_ID / SECRET / REDIRECT_URI). */
  configured: boolean
  /** Tokens can be stored (WIDGET_SECRET_KEY is set). */
  canStoreToken: boolean
  connected: boolean
  viewer: AniListViewer | null
  /** When the stored token stops working (AniList tokens last a year, without refresh). */
  expiresAt: number | null
  /** The background worker announces new episodes. */
  worker: boolean
  lastSyncAt: number | null
  lastSyncError: string | null
}

/** Posted by the OAuth callback popup to its opener. */
export const ANILIST_CONNECTED_MESSAGE = 'foxos:anilist-connected'

export const ANILIST_GRAPHQL = 'https://graphql.anilist.co'
