import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import express from 'express'
import { serveClient } from '../server/static'

test('shared static serving preserves API errors, deep links, and fingerprinted asset caching', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'foxos-static-'))
  await mkdir(join(directory, 'assets'))
  await writeFile(join(directory, 'index.html'), '<!doctype html><title>FoxOS</title>')
  await writeFile(join(directory, 'assets', 'app-test.js'), 'console.log("FoxOS")')
  const app = express()
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route' })
  })
  serveClient(app, directory)
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  try {
    const page = await fetch(`${base}/a/deep/link`)
    assert.equal(page.status, 200)
    assert.ok((await page.text()).includes('<title>FoxOS</title>'))
    assert.match(page.headers.get('cache-control')!, /max-age=0/)
    const asset = await fetch(`${base}/assets/app-test.js`)
    assert.equal(asset.status, 200)
    assert.match(asset.headers.get('cache-control')!, /immutable/)
    assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404)
    const missingApi = await fetch(`${base}/api/nonexistent`)
    assert.equal(missingApi.status, 404)
    assert.deepEqual(await missingApi.json(), { error: 'Unknown API route' })
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    if (!resolve(directory).startsWith(resolve(tmpdir()) + sep + 'foxos-static-'))
      throw new Error('Unsafe fixture cleanup path')
    await rm(directory, { recursive: true, force: true })
  }
})
