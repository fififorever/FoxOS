import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Dexie from 'dexie'
import { COLLECTIONS } from '../shared/storage'
import { IndexedDbDriver } from '../src/os/storage/indexedDbDriver'

for (const version of [6, 7, 8, 9])
  test(`browser schema ${version} preserves retired recordings and fresh databases only create retained collections`, async () => {
    await Dexie.delete('foxos')
    const legacy = new Dexie('foxos')
    legacy
      .version(version)
      .stores(
        Object.fromEntries(
          [
            ...COLLECTIONS.filter(
              (name) =>
                name !== 'sleeplogs' &&
                !(version < 8 && ['reminders', 'reminderlists', 'reminderstate'].includes(name)) &&
                !(version < 7 && ['workouts', 'workoutlogs'].includes(name)),
            ),
            'voicesessions',
            'voicechecks',
            'voiceclips',
          ].map((name) => [name, 'id']),
        ),
      )
    const note = { id: 'note', title: 'Keep my note' }
    const recording = { id: 'clip', data: new Uint8Array([1, 2, 3]) }
    await legacy.table('notes').put(note)
    await legacy.table('voiceclips').put(recording)
    legacy.close()
    try {
      const driver = new IndexedDbDriver()
      assert.deepEqual(await driver.getAll('notes'), [note])
      assert.deepEqual(await driver.getAll('sleeplogs'), [])
      const preserved = new Dexie('foxos')
      await preserved.open()
      assert.deepEqual(await preserved.table('voiceclips').get('clip'), recording)
      preserved.close()
      await Dexie.delete('foxos')
      assert.deepEqual(await new IndexedDbDriver().getAll('notes'), [])
      const fresh = new Dexie('foxos')
      await fresh.open()
      assert.deepEqual(fresh.tables.map((table) => table.name).sort(), [...COLLECTIONS].sort())
      fresh.close()
    } finally {
      await Dexie.delete('foxos')
    }
  })
