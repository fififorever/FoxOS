import express, { type Express } from 'express'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Serve the built client and its routes from the application server. */
export function serveClient(app: Express, directory = fileURLToPath(new URL('../dist/', import.meta.url))) {
  const index = join(directory, 'index.html')
  if (!existsSync(index)) throw new Error('dist/ is missing. Run npm run build first.')
  app.use('/assets', express.static(join(directory, 'assets'), { immutable: true, maxAge: '1y' }), (_req, res) => {
    res.status(404).end()
  })
  app.use(express.static(directory, { maxAge: 0 }))
  app.get(/.*/, (_req, res) => res.sendFile(index))
}
