import type { CollectionName, StorageUsage, StoredRecord } from '@shared/storage'

export type StorageBackend = 'mariadb' | 'indexeddb'

/**
 * Low-level persistence driver. OS services (filesystem, notes, key-value store)
 * talk to this interface only, so the backing store can change without touching them.
 */
export interface StorageDriver {
  readonly backend: StorageBackend
  readonly description: string
  getAll<T extends StoredRecord>(collection: CollectionName): Promise<T[]>
  put(collection: CollectionName, records: StoredRecord[]): Promise<void>
  delete(collection: CollectionName, ids: string[]): Promise<void>
  clear(collection: CollectionName): Promise<void>
  usage(): Promise<StorageUsage>
}
