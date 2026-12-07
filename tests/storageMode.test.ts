import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiDriver } from '../src/os/storage/apiDriver'
import { initStorage, storage } from '../src/os/storage'

test('server storage failures block startup instead of switching to a separate browser database', async () => {
  const connect = ApiDriver.connect
  ApiDriver.connect = async () => {
    throw new Error('Database unavailable')
  }
  try {
    assert.equal((await initStorage('browser')).backend, 'indexeddb')
    await assert.rejects(initStorage(), /Database unavailable/)
    assert.throws(() => storage(), /before initStorage/)
    await assert.rejects(initStorage('invalid'), /must be server or browser/)
    const server = new ApiDriver('test')
    ApiDriver.connect = async () => server
    assert.equal(await initStorage(), server)
  } finally {
    ApiDriver.connect = connect
  }
})
