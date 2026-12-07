import express from 'express'
import { existsSync } from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

/**
 * Production web server: serves the built client (dist/) and forwards /api to the FoxOS API.
 * The browser sees one origin, which the API's session cookies and same-origin check rely on.
 */

const distDir = fileURLToPath(new URL('../dist', import.meta.url))
if (!existsSync(`${distDir}/index.html`)) throw new Error('dist/ is missing. Run `npm run build` first.')

const api = new URL(process.env.API_URL ?? `http://127.0.0.1:${process.env.PORT ?? 4173}`)
const app = express()
app.disable('x-powered-by')

app.use('/api', (req, res) => {
  const headers = { ...req.headers }
  // Keep the browser's Host header (the API compares it with Origin) and pass on who the client
  // is, appended to any chain from a proxy in front of us. The API trusts it via TRUST_PROXY.
  headers['x-forwarded-for'] = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ')
  headers['x-forwarded-proto'] ??= req.protocol
  const upstream = http.request(
    { hostname: api.hostname, port: api.port, method: req.method, path: req.originalUrl, headers },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers)
      response.pipe(res)
    },
  )
  upstream.on('error', (error) => {
    console.error(`API proxy error: ${error.message}`)
    if (res.headersSent) res.end()
    else res.status(502).json({ error: 'The FoxOS API is unavailable.' })
  })
  // SSE subscriptions must be released when the browser closes its app/window.
  res.on('close', () => upstream.destroy())
  req.pipe(upstream)
})

// Vite fingerprints everything in /assets, so it can be cached for good; index.html must not be.
app.use('/assets', express.static(`${distDir}/assets`, { immutable: true, maxAge: '1y' }))
app.use(express.static(distDir, { maxAge: 0 }))
app.get(/.*/, (_req, res) => res.sendFile(`${distDir}/index.html`))

const port = Number(process.env.WEB_PORT ?? 3000)
const host = process.env.WEB_HOST ?? '127.0.0.1'
const server = app.listen(port, host, () => {
  console.log(`FoxOS web listening on http://${host}:${port} (API at ${api.origin})`)
  process.send?.('ready')
})

let stopping = false
function shutdown(signal: string) {
  if (stopping) return
  stopping = true
  console.log(`${signal} received, shutting down`)
  server.close(() => process.exit(0))
  server.closeIdleConnections()
  setTimeout(() => process.exit(1), 8000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
