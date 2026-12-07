import { kvFlush } from './kv'
import { flushNotes } from './notes/store'
import { flushAllRecords } from './personal/recordStore'
import { persist } from './storage'

/** Writes every pending debounced change (settings, notes, personal records) to storage. */
export async function flushEverything(): Promise<void> {
  await kvFlush()
  await flushNotes()
  await flushAllRecords()
  await persist.flush()
}
