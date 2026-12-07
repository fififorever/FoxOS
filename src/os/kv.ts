import { persist, storage } from './storage'

/**
 * Small key-value store for settings, desktop layout, window session, app history, etc.
 * Values are cached in memory at boot so reads are synchronous; writes are debounced per key.
 */
const cache = new Map<string, unknown>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

type KvRecord = { id: string; value: unknown }

export async function loadKv(): Promise<void> {
  cache.clear()
  const records = await storage().getAll<KvRecord>('kv')
  for (const record of records) cache.set(record.id, record.value)
}

export function kvGet<T>(key: string, fallback: T): T {
  return cache.has(key) ? (cache.get(key) as T) : fallback
}

export function kvSet(key: string, value: unknown, debounceMs = 250): void {
  cache.set(key, value)
  clearTimeout(timers.get(key))
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key)
      void persist.put('kv', [{ id: key, value: cache.get(key) }])
    }, debounceMs),
  )
}

export function kvDelete(key: string): void {
  cache.delete(key)
  clearTimeout(timers.get(key))
  timers.delete(key)
  void persist.delete('kv', [key])
}

export function kvEntries(): KvRecord[] {
  return Array.from(cache, ([id, value]) => ({ id, value }))
}

/** Writes any debounced values immediately (used before reload/export). */
export async function kvFlush(): Promise<void> {
  const pending = Array.from(timers.keys())
  for (const key of pending) clearTimeout(timers.get(key))
  timers.clear()
  await persist.put(
    'kv',
    pending.filter((key) => cache.has(key)).map((key) => ({ id: key, value: cache.get(key) })),
  )
  await persist.flush()
}
