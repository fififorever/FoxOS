import {
  ANIME_SETTINGS_KEY,
  ANIME_WORKER_KEY,
  defaultAnimeSettings,
  trackedId,
  type AnimeSettings,
  type AnimeWorkerState,
  type TitleLanguage,
  type TrackedAnime,
} from '../../shared/anime.ts'
import type { DiscordMessage } from '../../shared/care/messages.ts'
import { CARE_SETTINGS_KEY, defaultCareSettings, type CareSettings } from '../../shared/care/models.ts'
import type { StoredRecord } from '../../shared/storage.ts'
import { serverDelivery } from '../care/delivery.ts'
import { appNotificationPreference } from '../../shared/notificationPreferences.ts'
import * as db from '../db.ts'
import { open } from '../secrets.ts'
import { runTick } from '../workers.ts'
import { usersWithApp } from '../appAccess.ts'
import { anilist, AniListError } from './anilist.ts'

const TICK_MS = Number(process.env.ANIME_TICK_MS ?? 5 * 60_000)
const SYNC_EVERY_MS = 60 * 60_000
/** After downtime, only announce the last day's episodes rather than a backlog. */
const MAX_LOOKBACK_MS = 24 * 60 * 60_000

type Title = { romaji: string | null; english: string | null; native: string | null }
export const pickTitle = (t: Title, lang: TitleLanguage) => t[lang] || t.english || t.romaji || t.native || 'Untitled'

export async function workerState(userId: string): Promise<AnimeWorkerState> {
  return {
    checkedUntil: null,
    lastSyncAt: null,
    lastSyncError: null,
    ...((await db.getKv<Partial<AnimeWorkerState>>(userId, ANIME_WORKER_KEY)) ?? {}),
  }
}

async function connectionToken(userId: string): Promise<{ token: string; anilistId: number } | null> {
  const row = await db.getAniList(userId)
  if (!row || row.expires_at <= Date.now()) return null
  try {
    return { token: open(row.token).token, anilistId: row.anilist_id }
  } catch {
    return null
  }
}

// ---- list sync ----------------------------------------------------------------------

const LIST_QUERY = `query ($userId: Int, $status: [MediaListStatus]) {
  MediaListCollection(userId: $userId, type: ANIME, status_in: $status) {
    lists { entries { media { id title { romaji english native } coverImage { large } } } }
  }
}`
type ListData = {
  MediaListCollection: {
    lists: { entries: { media: { id: number; title: Title; coverImage: { large: string | null } } }[] }[]
  }
}

/**
 * Mirrors the enabled AniList lists into the tracked shows: list shows are added as `sync`
 * records, `sync` records whose show left the lists are removed, and shows the user added
 * themselves are never touched. With both lists disabled, the mirror is empty.
 */
export async function syncLists(userId: string, settings: AnimeSettings): Promise<{ added: number; removed: number }> {
  const connection = await connectionToken(userId)
  if (!connection) throw new AniListError(401, 'AniList is not connected.')
  const status = [
    ...(settings.syncWatching ? ['CURRENT', 'REPEATING'] : []),
    ...(settings.syncPlanning ? ['PLANNING'] : []),
  ]
  const media = new Map<number, ListData['MediaListCollection']['lists'][number]['entries'][number]['media']>()
  if (status.length) {
    const data = await anilist<ListData>(LIST_QUERY, { userId: connection.anilistId, status }, connection.token)
    for (const list of data.MediaListCollection.lists)
      for (const entry of list.entries) media.set(entry.media.id, entry.media)
  }
  const tracked = (await db.getAll(userId, 'animetracked')) as unknown as TrackedAnime[]
  const byMedia = new Map(tracked.map((t) => [t.mediaId, t]))
  const now = Date.now()
  const writes: TrackedAnime[] = []
  for (const m of media.values()) {
    const existing = byMedia.get(m.id)
    const title = pickTitle(m.title, settings.titleLanguage)
    if (!existing)
      writes.push({
        id: trackedId(m.id),
        created: now,
        modified: now,
        mediaId: m.id,
        title,
        coverUrl: m.coverImage.large,
        alerts: settings.syncAlerts,
        source: 'sync',
      })
    else if (existing.source === 'sync' && (existing.title !== title || existing.coverUrl !== m.coverImage.large))
      writes.push({ ...existing, title, coverUrl: m.coverImage.large, modified: now })
  }
  const removed = tracked.filter((t) => t.source === 'sync' && !media.has(t.mediaId)).map((t) => t.id)
  await db.putMany(userId, 'animetracked', writes as unknown as StoredRecord[])
  await db.deleteMany(userId, 'animetracked', removed)
  return { added: writes.filter((w) => !byMedia.has(w.mediaId)).length, removed: removed.length }
}

// ---- new-episode alerts --------------------------------------------------------------

const AIRED_QUERY = `query ($ids: [Int], $from: Int, $to: Int, $page: Int) {
  Page(page: $page, perPage: 50) {
    pageInfo { hasNextPage }
    airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) {
      episode airingAt media { id title { romaji english native } coverImage { large } siteUrl episodes }
    }
  }
}`
type Aired = {
  episode: number
  airingAt: number
  media: { id: number; title: Title; coverImage: { large: string | null }; siteUrl: string; episodes: number | null }
}
type AiredData = { Page: { pageInfo: { hasNextPage: boolean }; airingSchedules: Aired[] } }

/** Episodes of these shows that aired in (from, to], oldest first. Times are in ms; AniList's bounds are exclusive, hence the +1. */
export async function airedBetween(ids: number[], from: number, to: number): Promise<Aired[]> {
  const out: Aired[] = []
  for (let i = 0; i < ids.length; i += 50) {
    for (let page = 1; page <= 5; page++) {
      const data = await anilist<AiredData>(AIRED_QUERY, {
        ids: ids.slice(i, i + 50),
        from: Math.floor(from / 1000),
        to: Math.floor(to / 1000) + 1,
        page,
      })
      out.push(...data.Page.airingSchedules)
      if (!data.Page.pageInfo.hasNextPage) break
    }
  }
  return out.sort((a, b) => a.airingAt - b.airingAt)
}

function discordMessage(episodes: Aired[], lang: TitleLanguage): DiscordMessage {
  return {
    content: episodes.length === 1 ? 'A new episode is out' : `${episodes.length} new episodes are out`,
    embeds: episodes.slice(0, 10).map((e) => ({
      title: `${pickTitle(e.media.title, lang)} · Episode ${e.episode}${e.media.episodes ? ` of ${e.media.episodes}` : ''}`,
      description: e.episode === e.media.episodes ? 'Final episode.' : 'Now airing.',
      url: e.media.siteUrl,
      color: 0x3db4f2,
      fields: [],
      thumbnail: e.media.coverImage.large ? { url: e.media.coverImage.large } : undefined,
      timestamp: new Date(e.airingAt * 1000).toISOString(),
    })),
  }
}

async function announce(userId: string, episodes: Aired[], settings: AnimeSettings) {
  const care: CareSettings = {
    ...defaultCareSettings(),
    ...((await db.getKv<Partial<CareSettings>>(userId, CARE_SETTINGS_KEY)) ?? {}),
  }
  // Preserve the old Discord choice until the user sets a central per-app preference.
  const channels: CareSettings = {
    ...care,
    notifyFoxOS: care.notifyFoxOS && settings.alertFoxOS,
    appNotifications: {
      ...care.appNotifications,
      anime: {
        ...care.appNotifications?.anime,
        discord: appNotificationPreference(care, 'anime', 'discord', settings.alertDiscord),
      },
    },
  }
  const names = episodes.map((e) => `${pickTitle(e.media.title, settings.titleLanguage)} ep ${e.episode}`)
  const title =
    episodes.length === 1
      ? `New episode: ${pickTitle(episodes[0].media.title, settings.titleLanguage)}`
      : `${episodes.length} new anime episodes`
  const message =
    episodes.length === 1
      ? `Episode ${episodes[0].episode} is out.`
      : names.slice(0, 6).join(', ') + (names.length > 6 ? ', ...' : '')
  await serverDelivery(userId).send(
    {
      type: 'ANIME_EPISODE',
      subject: title,
      foxos: { title, message, appId: 'anime' },
      discord: discordMessage(episodes, settings.titleLanguage),
    },
    channels,
  )
}

/** One account: list sync (hourly) and announcing episodes that aired since the last tick. */
export async function animeTick(userId: string, now = Date.now()): Promise<void> {
  const settings = {
    ...defaultAnimeSettings(),
    ...((await db.getKv<Partial<AnimeSettings>>(userId, ANIME_SETTINGS_KEY)) ?? {}),
  }
  const state = await workerState(userId)
  let changed = false

  if ((await db.getAniList(userId)) && (state.lastSyncAt ?? 0) <= now - SYNC_EVERY_MS) {
    try {
      await syncLists(userId, settings)
      state.lastSyncError = null
    } catch (error) {
      state.lastSyncError = (error as Error).message
    }
    state.lastSyncAt = now
    changed = true
  }

  if (state.checkedUntil === null) {
    // First run: start from now instead of announcing whatever already aired.
    state.checkedUntil = now
    changed = true
  } else {
    const tracked = ((await db.getAll(userId, 'animetracked')) as unknown as TrackedAnime[]).filter((t) => t.alerts)
    if (tracked.length) {
      const episodes = await airedBetween(
        tracked.map((t) => t.mediaId),
        Math.max(state.checkedUntil, now - MAX_LOOKBACK_MS),
        now,
      )
      if (episodes.length) await announce(userId, episodes, settings)
    }
    // Only advanced once the lookup succeeded, so a failed tick is retried rather than skipped.
    state.checkedUntil = now
    changed = true
  }
  if (changed) await db.setKv(userId, ANIME_WORKER_KEY, state)
}

let running = false

async function tick() {
  if (running) return
  running = true
  try {
    for (const user of await usersWithApp('anime')) {
      try {
        await animeTick(user.id)
      } catch (error) {
        console.error(`[anime] tick failed for ${user.username}: ${(error as Error).message}`)
      }
    }
  } finally {
    running = false
  }
}

export const animeWorkerEnabled = () => process.env.ANIME_WORKER !== 'false'

/** Announces new episodes of tracked anime for every account (ANIME_WORKER=false disables it). */
export function startAnimeWorker() {
  if (!animeWorkerEnabled()) return
  runTick('anime', tick)
  setInterval(() => runTick('anime', tick), TICK_MS).unref()
  console.log(`[anime] episode worker running every ${TICK_MS / 1000}s`)
}
