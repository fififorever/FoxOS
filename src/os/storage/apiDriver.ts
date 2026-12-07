import type { CollectionName, HealthResponse, StorageUsage, StoredRecord } from '@shared/storage'
import { apiRequest as request } from '../api'
import type { StorageDriver } from './types'

/** Persists through the FoxOS API server into MariaDB. */
export class ApiDriver implements StorageDriver {
  readonly backend = 'mariadb' as const
  readonly description: string

  constructor(serverVersion: string) {
    this.description = `MariaDB ${serverVersion} via FoxOS API`
  }

  static async connect(timeoutMs = 2500): Promise<ApiDriver> {
    const health = await request<HealthResponse>('/health', { signal: AbortSignal.timeout(timeoutMs) })
    if (!health.ok) throw new Error(health.error ?? 'Database unavailable')
    return new ApiDriver(health.serverVersion ?? 'unknown')
  }

  getAll<T extends StoredRecord>(collection: CollectionName) {
    return request<T[]>(`/${collection}`)
  }

  put(collection: CollectionName, records: StoredRecord[]) {
    return request<void>(`/${collection}/put`, { method: 'POST', json: records })
  }

  delete(collection: CollectionName, ids: string[]) {
    return request<void>(`/${collection}/delete`, { method: 'POST', json: ids })
  }

  clear(collection: CollectionName) {
    return request<void>(`/${collection}`, { method: 'DELETE' })
  }

  usage() {
    return request<StorageUsage>('/usage')
  }
}
