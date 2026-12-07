import Dexie from 'dexie'
import { COLLECTIONS, isCollection, type CollectionName, type StoredRecord } from '@shared/storage'
import { flushEverything } from './flush'
import { persist, storage } from './storage'
import { FOXOS_VERSION } from './system'
import { apiRequest } from './api'

/**
 * FoxOS archive format. Every collection is exported as-is, so new record types are included
 * automatically. Older formats are migrated on import (see `migrate`).
 */
export const ARCHIVE_VERSION = 2

export type FoxArchive = {
  format: 'foxos'
  version: typeof ARCHIVE_VERSION
  foxosVersion: string
  exportedAt: string
  data: Partial<Record<CollectionName, StoredRecord[]>>
}

/** Version 1 (FoxOS 1.0): settings, filesystem and notes only. */
type ArchiveV1 = {
  format: 'foxos-archive'
  version: 1
  foxosVersion: string
  exportedAt: string
  kv: StoredRecord[]
  fs: StoredRecord[]
  notes: StoredRecord[]
}

/** Keys that describe this device's session rather than the user's data. */
const DEVICE_KEYS = new Set(['session.windows'])

export async function buildArchive(): Promise<FoxArchive> {
  await flushEverything()
  const data: FoxArchive['data'] = {}
  const driver = storage()
  for (const collection of COLLECTIONS) {
    const records =
      driver.backend === 'mariadb'
        ? await apiRequest<StoredRecord[]>(`/export/${collection}`)
        : await driver.getAll(collection)
    data[collection] = collection === 'kv' ? records.filter((r) => !DEVICE_KEYS.has(r.id)) : records
  }
  return {
    format: 'foxos',
    version: ARCHIVE_VERSION,
    foxosVersion: FOXOS_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  }
}

export async function downloadArchive(): Promise<number> {
  const archive = await buildArchive()
  const blob = new Blob([JSON.stringify(archive)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `foxos-backup-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return blob.size
}

const isRecords = (value: unknown): value is StoredRecord[] =>
  Array.isArray(value) && value.every((r) => r && typeof r === 'object' && typeof r.id === 'string')

/** Upgrades any supported archive to the current format, or explains why it can't. */
export function migrate(raw: unknown): FoxArchive {
  const value = raw as Partial<ArchiveV1> & Partial<FoxArchive>
  if (value?.format === 'foxos-archive' && value.version === 1) {
    if (!isRecords(value.kv) || !isRecords(value.fs) || !isRecords(value.notes))
      throw new Error('This FoxOS 1.0 archive is damaged.')
    return {
      format: 'foxos',
      version: ARCHIVE_VERSION,
      foxosVersion: value.foxosVersion ?? '1.0.0',
      exportedAt: value.exportedAt ?? '',
      data: { kv: value.kv, fs: value.fs, notes: value.notes },
    }
  }
  if (value?.format === 'foxos' && typeof value.version === 'number') {
    if (value.version > ARCHIVE_VERSION)
      throw new Error(`This archive was made by a newer FoxOS (format ${value.version}). Update FoxOS to import it.`)
    if (!value.data || typeof value.data !== 'object') throw new Error('This archive has no data section.')
    const data: FoxArchive['data'] = {}
    for (const [collection, records] of Object.entries(value.data)) {
      // Unknown collections (from a future FoxOS) are skipped rather than rejected.
      if (!isCollection(collection)) continue
      if (!isRecords(records)) throw new Error(`The "${collection}" section of this archive is damaged.`)
      data[collection] = records
    }
    return { ...(value as FoxArchive), data }
  }
  throw new Error('This is not a FoxOS archive.')
}

/** Replaces all FoxOS data with the archive's contents. The caller should restart FoxOS. */
export async function importArchive(file: File): Promise<void> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new Error('The file is not valid JSON.')
  }
  const archive = migrate(parsed)
  if (!archive.data.fs?.some((n) => n.id === 'root'))
    throw new Error('The archive does not contain a FoxOS filesystem.')
  await flushEverything()
  for (const collection of COLLECTIONS) {
    await persist.clear(collection)
    await persist.put(collection, archive.data[collection] ?? [])
  }
  await persist.flush()
}

/** Wipes every collection in the active backend. FoxOS re-seeds itself on next boot. */
export async function resetFoxOS(): Promise<void> {
  await flushEverything()
  for (const collection of COLLECTIONS) await storage().clear(collection)
}

/** Deletes data kept in this browser only (the IndexedDB copy), leaving the server untouched. */
export async function clearBrowserData(): Promise<void> {
  await Dexie.delete('foxos')
  localStorage.clear()
  sessionStorage.clear()
}
