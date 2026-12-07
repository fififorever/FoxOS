import assert from 'node:assert/strict'
import { test } from 'node:test'
import { npmDependencies, olderThan } from '../shared/dependencies'
test('dependency scans preserve unresolved ranges and extract nested lockfile versions', () => {
  assert.deepEqual(npmDependencies(JSON.stringify({ dependencies: { react: '^19.0.0', '@scope/pkg': '1.2.3' } })), [
    { name: '@scope/pkg', version: '1.2.3', exact: true },
    { name: 'react', version: '^19.0.0', exact: false },
  ])
  const deps = npmDependencies(
    JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': { version: '9.0.0' },
        'node_modules/a': { version: '1.0.0' },
        'node_modules/a/node_modules/@scope/pkg': { version: '2.0.0' },
        'node_modules/a/node_modules/a': { version: '0.9.0' },
      },
    }),
  )
  assert.equal(deps.length, 3)
  assert.ok(deps.some((d) => d.name === '@scope/pkg' && d.version === '2.0.0'))
  assert.equal(olderThan('2.9.0', '2.10.0'), true)
  assert.equal(olderThan('3.0.0', '2.10.0'), false)
  assert.equal(olderThan('2.10.0-beta.1', '2.10.0'), null)
})
