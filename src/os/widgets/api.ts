import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  FeedResult,
  GuestsSnapshot,
  HealthSnapshot,
  IntegrationInput,
  IntegrationsStatus,
  IntegrationSummary,
  IntegrationTestResult,
  PingResult,
} from '@shared/widgets'
import { create } from 'zustand'
import { apiRequest } from '@/os/api'
import { storage } from '@/os/storage'

/** Feeds, status checks and integrations go through the FoxOS API; local browser mode has none. */
export const serverAvailable = () => storage().backend === 'mariadb'

let status: Promise<IntegrationsStatus | null> | null = null
export function getWidgetsStatus(): Promise<IntegrationsStatus | null> {
  if (!serverAvailable()) return Promise.resolve(null)
  status ??= apiRequest<IntegrationsStatus>('/widgets/status').catch(() => {
    status = null
    return null
  })
  return status
}

export const fetchFeed = (url: string) => apiRequest<FeedResult>(`/widgets/feed?url=${encodeURIComponent(url)}`)
export const pingUrls = (urls: string[]) =>
  apiRequest<PingResult[]>('/widgets/ping', { method: 'POST', json: { urls } })
export const fetchHealth = (id: string) =>
  apiRequest<HealthSnapshot>(`/widgets/integrations/${encodeURIComponent(id)}/health`)
export const fetchGuests = (id: string) =>
  apiRequest<GuestsSnapshot>(`/widgets/integrations/${encodeURIComponent(id)}/guests`)
export const testIntegration = (id: string) =>
  apiRequest<IntegrationTestResult>(`/widgets/integrations/${encodeURIComponent(id)}/test`, { method: 'POST' })

type IntegrationsState = {
  items: IntegrationSummary[]
  loaded: boolean
  error: string | null
  load: () => Promise<void>
  save: (id: string, input: IntegrationInput) => Promise<IntegrationSummary>
  remove: (id: string) => Promise<void>
}

/** The signed-in user's integrations, without secrets. */
export const useIntegrations = create<IntegrationsState>((set, get) => ({
  items: [],
  loaded: false,
  error: null,
  load: async () => {
    if (!serverAvailable()) return set({ loaded: true, error: 'Integrations need the FoxOS server.' })
    try {
      set({ items: await apiRequest<IntegrationSummary[]>('/widgets/integrations'), loaded: true, error: null })
    } catch (error) {
      set({ loaded: true, error: (error as Error).message })
    }
  },
  save: async (id, input) => {
    const saved = await apiRequest<IntegrationSummary>(`/widgets/integrations/${encodeURIComponent(id)}`, {
      method: 'PUT',
      json: input,
    })
    const exists = get().items.some((i) => i.id === id)
    set((s) => ({
      items: exists
        ? s.items.map((i) => (i.id === id ? saved : i))
        : [...s.items, saved].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    return saved
  },
  remove: async (id) => {
    await apiRequest<void>(`/widgets/integrations/${encodeURIComponent(id)}`, { method: 'DELETE' })
    set((s) => ({ items: s.items.filter((i) => i.id !== id) }))
  },
}))

type Entry = { at: number; data?: unknown; error?: string; inflight?: Promise<void> }
const cache = new Map<string, Entry>()
const listeners = new Map<string, Set<() => void>>()

function emit(key: string) {
  for (const listener of listeners.get(key) ?? []) listener()
}

function refreshKey(key: string, load: () => Promise<unknown>, maxAgeMs: number): Promise<void> {
  const entry = cache.get(key)
  if (entry?.inflight) return entry.inflight
  if (entry && Date.now() - entry.at < maxAgeMs) return Promise.resolve()
  const inflight = load()
    .then((data) => void cache.set(key, { at: Date.now(), data }))
    .catch((error: Error) => void cache.set(key, { at: Date.now(), data: cache.get(key)?.data, error: error.message }))
    .finally(() => emit(key))
  cache.set(key, { ...(entry ?? { at: 0 }), inflight })
  return inflight
}

/**
 * Polls `load` every `intervalMs` while the page is visible. Widgets asking for the same key share
 * one request and one result, so two widgets on the same feed don't double the traffic.
 * A null key disables polling (e.g. no feed configured yet).
 */
export function usePolled<T>(key: string | null, load: () => Promise<T>, intervalMs: number) {
  const [, setTick] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    if (!key) return
    const listener = () => setTick((t) => t + 1)
    if (!listeners.has(key)) listeners.set(key, new Set())
    listeners.get(key)!.add(listener)
    const run = () => {
      if (!document.hidden) void refreshKey(key, () => loadRef.current(), intervalMs / 2)
    }
    run()
    const timer = setInterval(run, intervalMs)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
      listeners.get(key)?.delete(listener)
    }
  }, [key, intervalMs])

  const refresh = useCallback(() => {
    if (key) void refreshKey(key, () => loadRef.current(), 0)
  }, [key])

  const entry = key ? cache.get(key) : undefined
  return {
    data: entry?.data as T | undefined,
    error: entry?.error ?? null,
    loading: !!entry?.inflight && entry.data === undefined,
    refresh,
  }
}
