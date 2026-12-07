import { create } from 'zustand'
import {
  ANILIST_CONNECTED_MESSAGE,
  ANIME_SETTINGS_KEY,
  ANIME_WORKER_KEY,
  defaultAnimeSettings,
  trackedId,
  type AnimeSettings,
  type AnimeStatus,
  type TrackedAnime,
} from '@shared/anime'
import { apiRequest } from '@/os/api'
import { kvDelete, kvGet, kvSet } from '@/os/kv'
import { notify } from '@/os/notifications/store'
import { createRecordStore } from '@/os/personal/recordStore'
import { serverAvailable } from '@/os/widgets/api'
import { titleOf, type MediaCard } from './anilist'

/** Shows opted into release tracking. The server's worker also writes here (AniList list sync). */
export const trackedStore = createRecordStore<TrackedAnime>('animetracked', () => ({
  mediaId: 0,
  title: '',
  coverUrl: null,
  alerts: true,
  source: 'manual',
}))

// ---- settings -------------------------------------------------------------------------

const settingsStore = create<{ settings: AnimeSettings | null }>(() => ({ settings: null }))

/** Read lazily: this module loads before the kv store does (the app list imports it). */
export const animeSettings = (): AnimeSettings =>
  settingsStore.getState().settings ?? {
    ...defaultAnimeSettings(),
    ...kvGet<Partial<AnimeSettings>>(ANIME_SETTINGS_KEY, {}),
  }

export function useAnimeSettings(): AnimeSettings {
  return settingsStore((s) => s.settings) ?? animeSettings()
}

export function updateAnimeSettings(patch: Partial<AnimeSettings>) {
  const settings = { ...animeSettings(), ...patch }
  settingsStore.setState({ settings })
  kvSet(ANIME_SETTINGS_KEY, settings)
}

// ---- tracking -------------------------------------------------------------------------

export function track(media: MediaCard) {
  const existing = trackedStore.get(trackedId(media.id))
  // Tracking a synced show pins it, so leaving the AniList list no longer removes it.
  if (existing) return void trackedStore.update(existing.id, { source: 'manual' })
  const now = Date.now()
  trackedStore.upsert({
    id: trackedId(media.id),
    created: now,
    modified: now,
    mediaId: media.id,
    title: titleOf(media, animeSettings().titleLanguage),
    coverUrl: media.coverImage.large,
    alerts: true,
    source: 'manual',
  })
}

export const untrack = (mediaId: number) => trackedStore.remove(trackedId(mediaId))

export async function resetAnimeData() {
  await trackedStore.clear()
  kvDelete(ANIME_SETTINGS_KEY)
  kvDelete(ANIME_WORKER_KEY)
  settingsStore.setState({ settings: null })
}

// ---- AniList connection ---------------------------------------------------------------

type ConnectionState = {
  status: AnimeStatus | null
  loading: boolean
  load: () => Promise<void>
  connect: () => void
  disconnect: () => Promise<void>
  syncNow: () => Promise<void>
}

/** Local browser mode has no server to hold a token: nothing is configured or connected. */
const LOCAL_STATUS: AnimeStatus = {
  configured: false,
  canStoreToken: false,
  connected: false,
  viewer: null,
  expiresAt: null,
  worker: false,
  lastSyncAt: null,
  lastSyncError: null,
}

export const useAniList = create<ConnectionState>((set, get) => ({
  status: null,
  loading: false,
  load: async () => {
    if (!serverAvailable()) return set({ status: LOCAL_STATUS })
    set({ loading: true })
    try {
      set({ status: await apiRequest<AnimeStatus>('/anime/status') })
    } catch {
      set({ status: LOCAL_STATUS })
    } finally {
      set({ loading: false })
    }
  },
  connect: () => {
    // A popup keeps FoxOS (and its windows) as they are; the callback page messages back.
    const popup = window.open('/api/anime/auth/start', 'foxos-anilist', 'width=520,height=720')
    if (!popup)
      return void notify({
        title: 'Popup blocked',
        message: 'Allow popups for FoxOS to sign in to AniList.',
        tone: 'error',
      })
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin || (event.data as { type?: string })?.type !== ANILIST_CONNECTED_MESSAGE)
        return
      window.removeEventListener('message', onMessage)
      void get()
        .load()
        .then(() => {
          const viewer = get().status?.viewer
          if ((event.data as { ok: boolean }).ok && viewer) {
            notify({
              title: 'AniList connected',
              message: `Signed in as ${viewer.name}.`,
              icon: 'anime',
              duration: 3000,
            })
            void get().syncNow()
          }
        })
    }
    window.addEventListener('message', onMessage)
  },
  disconnect: async () => {
    await apiRequest<void>('/anime/auth/disconnect', { method: 'POST' })
    await get().load()
  },
  syncNow: async () => {
    try {
      const result = await apiRequest<{ added: number; removed: number }>('/anime/sync', { method: 'POST' })
      await trackedStore.refresh()
      if (result.added || result.removed)
        notify({
          title: 'AniList synced',
          message: `${result.added} added, ${result.removed} removed from tracking.`,
          icon: 'anime',
          duration: 3000,
        })
    } catch (error) {
      notify({ title: 'AniList sync failed', message: (error as Error).message, tone: 'error' })
    }
    await get().load()
  },
}))
