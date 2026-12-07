import { useEffect } from 'react'
import { create, type StoreApi, type UseBoundStore } from 'zustand'
import type { CollectionName } from '@shared/storage'
import { uid } from '@/lib/id'
import { persist, storage } from '../storage'
import type { BaseRecord } from './models'

export type RecordState<T> = {
  items: T[]
  loaded: boolean
}

export type ReadOnlyRecordStore<T> = UseBoundStore<StoreApi<RecordState<T>>> & {
  collection: CollectionName
  /** Loads the collection once; concurrent callers share the same request. */
  load: () => Promise<void>
  get: (id: string) => T | undefined
  /** Re-reads storage; writable stores preserve pending local edits. */
  refresh: () => Promise<void>
}

export type RecordStore<T extends BaseRecord> = ReadOnlyRecordStore<T> & {
  /** Creates a record from defaults + input and persists it immediately. */
  create: (input?: Partial<Omit<T, 'id' | 'created' | 'modified'>>) => T
  /** Applies a change in memory immediately; persistence is debounced (autosave). */
  update: (id: string, change: Partial<T> | ((record: T) => Partial<T>)) => T | undefined
  remove: (id: string) => void
  /** Writes pending debounced changes now. */
  flush: () => Promise<void>
  /** Deletes every record in the collection (Settings > Applications > Reset). */
  clear: () => Promise<void>
  /** Inserts or replaces a record with a caller-chosen id (e.g. one check-in per day). */
  upsert: (record: T) => T
  /** Applies an explicit save or deletion after storage confirms the write. */
  commit: (change: { record: T } | { deleteId: string }) => Promise<void>
}

const registry: RecordStore<BaseRecord>[] = []

/**
 * Generic persisted collection of personal records. Data is loaded lazily, the first time
 * an app (or search, statistics, Fox) needs it, rather than at boot.
 */
export function createRecordStore<T extends BaseRecord>(
  collection: CollectionName,
  defaults: () => Omit<T, 'id' | 'created' | 'modified'>,
): RecordStore<T> {
  const state = create<RecordState<T>>(() => ({ items: [], loaded: false }))
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  /** When each record was removed locally, so a read already in flight can't bring it back. */
  const removedAt = new Map<string, number>()
  let loading: Promise<void> | null = null

  const persistSoon = (record: T) => {
    clearTimeout(timers.get(record.id))
    timers.set(
      record.id,
      setTimeout(() => {
        timers.delete(record.id)
        void persist.put(collection, [record])
      }, 400),
    )
  }

  const replace = (record: T) =>
    state.setState((s) => ({
      items: s.items.some((r) => r.id === record.id)
        ? s.items.map((r) => (r.id === record.id ? record : r))
        : [record, ...s.items],
    }))

  const removeLocal = (id: string) => {
    clearTimeout(timers.get(id))
    timers.delete(id)
    removedAt.set(id, Date.now())
    state.setState((s) => ({ items: s.items.filter((r) => r.id !== id) }))
  }

  const store = Object.assign(state, {
    collection,
    load: () => {
      if (state.getState().loaded) return Promise.resolve()
      loading ??= storage()
        .getAll<T>(collection)
        .then((items) => state.setState({ items, loaded: true }))
        .finally(() => (loading = null))
      return loading
    },
    get: (id: string) => state.getState().items.find((r) => r.id === id),
    create: (input = {}) => {
      const now = Date.now()
      const record = { ...defaults(), ...input, id: uid(), created: now, modified: now } as T
      state.setState((s) => ({ items: [record, ...s.items] }))
      void persist.put(collection, [record])
      return record
    },
    update: (id: string, change: Partial<T> | ((record: T) => Partial<T>)) => {
      let updated: T | undefined
      state.setState((s) => ({
        items: s.items.map((r) =>
          r.id === id
            ? (updated = { ...r, ...(typeof change === 'function' ? change(r) : change), modified: Date.now() })
            : r,
        ),
      }))
      if (updated) persistSoon(updated)
      return updated
    },
    remove: (id: string) => {
      removeLocal(id)
      void persist.delete(collection, [id])
    },
    flush: async () => {
      const ids = Array.from(timers.keys())
      for (const id of ids) clearTimeout(timers.get(id))
      timers.clear()
      await persist.put(
        collection,
        state.getState().items.filter((r) => ids.includes(r.id)),
      )
    },
    upsert: (record: T) => {
      replace(record)
      persistSoon(record)
      return record
    },
    commit: async (change: { record: T } | { deleteId: string }) => {
      await store.flush()
      if ('record' in change) {
        await persist.put(collection, [change.record], { requireSuccess: true })
        replace(change.record)
      } else {
        await persist.delete(collection, [change.deleteId], { requireSuccess: true })
        removeLocal(change.deleteId)
      }
    },
    refresh: async () => {
      if (!state.getState().loaded) return store.load()
      const startedAt = Date.now()
      // Let queued writes land first, or a just-created record would be missing from the read.
      await persist.flush()
      const fresh = (await storage().getAll<T>(collection)).filter((r) => !((removedAt.get(r.id) ?? -1) >= startedAt))
      for (const [id, at] of removedAt) if (at < startedAt) removedAt.delete(id)
      const local = new Map(state.getState().items.map((r) => [r.id, r]))
      // Local changes still pending, or made while the read was in flight, win over the server copy.
      const keepLocal = (r: T) => timers.has(r.id) || r.modified >= startedAt
      const freshIds = new Set(fresh.map((r) => r.id))
      state.setState({
        items: fresh
          .map((r) => {
            const mine = local.get(r.id)
            return mine && keepLocal(mine) ? mine : r
          })
          .concat([...local.values()].filter((r) => keepLocal(r) && !freshIds.has(r.id))),
      })
    },
    clear: async () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      state.setState({ items: [], loaded: true })
      await persist.clear(collection)
    },
  })
  registry.push(store as unknown as RecordStore<BaseRecord>)
  return store
}

/** Loads a store on mount and returns its records (empty until loaded). */
export function useRecords<T>(store: ReadOnlyRecordStore<T>): T[] {
  const items = store((s) => s.items)
  useEffect(() => void store.load(), [store])
  return items
}

export function useLoaded<T>(store: ReadOnlyRecordStore<T>): boolean {
  return store((s) => s.loaded)
}

/** Loads the given stores (or every personal store when none are given). */
export async function loadAll(...stores: { load: () => Promise<void> }[]): Promise<void> {
  await Promise.all((stores.length ? stores : registry).map((s) => s.load()))
}

export async function flushAllRecords(): Promise<void> {
  await Promise.all(registry.map((s) => s.flush()))
  await persist.flush()
}
