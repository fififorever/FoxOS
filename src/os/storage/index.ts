import type { CollectionName, StoredRecord } from '@shared/storage'
import { ApiDriver } from './apiDriver'
import type { StorageDriver } from './types'

export type { StorageDriver } from './types'

let driver: StorageDriver | null = null
let queue: Promise<unknown> = Promise.resolve()
let errorListener: ((error: unknown) => void) | null = null

/** Hosted instances require the API; browser-only storage is an explicit build option. */
export async function initStorage(mode = import.meta.env?.VITE_STORAGE_MODE ?? 'server'): Promise<StorageDriver> {
  driver = null
  if (mode !== 'server' && mode !== 'browser') throw new Error('VITE_STORAGE_MODE must be server or browser.')
  if (mode === 'browser') {
    const { IndexedDbDriver } = await import('./indexedDbDriver')
    driver = new IndexedDbDriver()
  } else {
    driver = await ApiDriver.connect()
  }
  return driver
}

export function storage(): StorageDriver {
  if (!driver) throw new Error('Storage used before initStorage()')
  return driver
}

export function onStorageError(listener: (error: unknown) => void) {
  errorListener = listener
}

/**
 * Writes are serialized so that, for example, a create followed by a rename
 * always reaches the database in order.
 */
function enqueue(task: () => Promise<void>, requireSuccess = false): Promise<void> {
  const next = queue.then(task)
  const settled = next.catch((error) => {
    if (!requireSuccess) errorListener?.(error)
  })
  queue = settled
  return requireSuccess ? next : settled
}

export const persist = {
  put: (collection: CollectionName, records: StoredRecord[], options?: { requireSuccess: boolean }) =>
    records.length ? enqueue(() => storage().put(collection, records), options?.requireSuccess) : Promise.resolve(),
  delete: (collection: CollectionName, ids: string[], options?: { requireSuccess: boolean }) =>
    ids.length ? enqueue(() => storage().delete(collection, ids), options?.requireSuccess) : Promise.resolve(),
  clear: (collection: CollectionName) => enqueue(() => storage().clear(collection)),
  /** Resolves once every queued write has been attempted. */
  flush: () => queue.then(() => undefined),
}
