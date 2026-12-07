import assert from 'node:assert/strict'
import { test } from 'node:test'
import { databaseConfig } from '../server/databaseConfig'

test('source database URLs retain explicit settings and Compose credentials preserve special characters', () => {
  const uri = 'mysql://user:encoded%40password@localhost:3307/workspace'
  assert.deepEqual(databaseConfig({ DATABASE_URL: uri }), { uri })
  const password = 'p@ss:/?#&$ with spaces'
  assert.deepEqual(
    databaseConfig({
      DATABASE_HOST: 'db',
      DATABASE_USER: 'foxos',
      DATABASE_NAME: 'foxos',
      DATABASE_PASSWORD: password,
    }),
    {
      host: 'db',
      port: 3306,
      user: 'foxos',
      password,
      database: 'foxos',
    },
  )
})

test('missing database settings and invalid ports fail before connecting', () => {
  assert.throws(() => databaseConfig({}), /configuration is missing/)
  for (const port of ['0', '65536', 'invalid']) {
    assert.throws(
      () =>
        databaseConfig({ DATABASE_HOST: 'db', DATABASE_USER: 'foxos', DATABASE_NAME: 'foxos', DATABASE_PORT: port }),
      /DATABASE_PORT/,
    )
  }
})
