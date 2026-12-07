import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initStorage, persist } from '../src/os/storage/index'
import { createRecordStore } from '../src/os/personal/recordStore'
import type { BaseRecord } from '../src/os/personal/models'

test('layout refresh receives remote moves and deletions while preserving pending local edits', async () => {
  const originalFetch = globalThis.fetch
  type Widget = BaseRecord & { x: number }
  let records: Widget[] = [{ id: 'remote', x: 1, created: 1, modified: 1 }]
  globalThis.fetch = async (input, init) => {
    const path = String(input)
    if (path === '/api/health') return Response.json({ ok: true, backend: 'mariadb' })
    if (path === '/api/widgets' && !init?.method) return Response.json(records)
    if (path === '/api/widgets/put') {
      for (const record of JSON.parse(String(init?.body)) as Widget[]) {
        records = records.filter((r) => r.id !== record.id).concat(record)
      }
      return new Response(null, { status: 204 })
    }
    throw new Error(`Unexpected request: ${path}`)
  }
  const store = createRecordStore<Widget>('widgets', () => ({ x: 0 }))
  try {
    await initStorage()
    await store.load()
    records = [{ ...records[0], x: 7, modified: 2 }]
    await store.refresh()
    assert.equal(store.get('remote')?.x, 7)
    store.update('remote', { x: 9 })
    await store.refresh()
    assert.equal(store.get('remote')?.x, 9, 'pending local move wins')
    await store.flush()
    await persist.flush()
    // Simulate a subsequent refresh after the local edit timestamp.
    await new Promise((resolve) => setTimeout(resolve, 5))
    records = []
    await store.refresh()
    assert.equal(store.getState().items.length, 0, 'remote deletion is reflected')
  } finally {
    await store.flush()
    await persist.flush()
    globalThis.fetch = originalFetch
  }
})
