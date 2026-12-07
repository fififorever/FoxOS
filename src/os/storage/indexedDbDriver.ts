import Dexie from 'dexie'
import { COLLECTIONS, type CollectionName, type StorageUsage, type StoredRecord } from '@shared/storage'
import type { StorageDriver } from './types'

const DATABASE_NAME = 'foxos'
const SCHEMA_VERSION = 10

/** Keep every existing table and index when upgrading; fresh databases contain active collections only. */
async function openDatabase(): Promise<Dexie> {
  const previous = new Dexie(DATABASE_NAME)
  const schema = Object.fromEntries(COLLECTIONS.map((name) => [name, 'id']))
  try {
    await previous.open()
    if (previous.verno > SCHEMA_VERSION) throw new Error('This browser database needs a newer version of FoxOS.')
    for (const table of previous.tables) {
      schema[table.name] = [table.schema.primKey.src, ...table.schema.indexes.map((index) => index.src)].join(',')
    }
  } catch (error) {
    if (!(error instanceof Dexie.NoSuchDatabaseError)) throw error
  } finally {
    previous.close()
  }
  const database = new Dexie(DATABASE_NAME)
  database.version(SCHEMA_VERSION).stores(schema)
  await database.open()
  return database
}

/** Browser-only storage, enabled explicitly with VITE_STORAGE_MODE=browser. */
export class IndexedDbDriver implements StorageDriver {
  readonly backend = 'indexeddb' as const
  readonly description = 'Browser IndexedDB (local to this browser)'
  private database: Promise<Dexie> | null = null

  private connect(): Promise<Dexie> {
    return (this.database ??= openDatabase().catch((error) => {
      this.database = null
      throw error
    }))
  }

  async getAll<T extends StoredRecord>(collection: CollectionName) {
    return (await this.connect()).table<T, string>(collection).toArray()
  }

  async put(collection: CollectionName, records: StoredRecord[]) {
    await (await this.connect()).table(collection).bulkPut(records)
  }

  async delete(collection: CollectionName, ids: string[]) {
    await (await this.connect()).table(collection).bulkDelete(ids)
  }

  async clear(collection: CollectionName) {
    await (await this.connect()).table(collection).clear()
  }

  async usage(): Promise<StorageUsage> {
    const estimate = await navigator.storage?.estimate?.()
    return { usedBytes: estimate?.usage ?? null, quotaBytes: estimate?.quota ?? null }
  }
}
