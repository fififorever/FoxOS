import { randomUUID } from 'node:crypto'
import { isUuid } from '../shared/ids.ts'

/** One provider for server records and browser ID reservations. Credentials never leave the server. */
export function createIdGenerator({
  username,
  token,
  fetcher = fetch,
  now = Date.now,
  warn = console.warn,
}: {
  username?: string
  token?: string
  fetcher?: typeof fetch
  now?: () => number
  warn?: (message: string) => void
}) {
  const configured = Boolean(username && token)
  let retryAfter = 0
  const counts = { remote: 0, local: 0 }
  const local = () => {
    counts.local++
    return randomUUID()
  }
  const generate = async (): Promise<string> => {
    if (!configured || now() < retryAfter) return local()
    try {
      const response = await fetcher('https://id.hep.gg/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, token, type: 'uuid' }),
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      })
      if (!response.ok) throw new Error('ID service unavailable')
      const body = (await response.json()) as { id?: unknown }
      if (!isUuid(body.id)) throw new Error('Invalid ID service response')
      counts.remote++
      return body.id.toLowerCase()
    } catch {
      if (now() >= retryAfter) warn('[ids] HEP.gg unavailable; using local UUIDs and retrying in 30 seconds.')
      retryAfter = now() + 30_000
      return local()
    }
  }
  return {
    configured,
    generate,
    status: () => ({ ...counts, coolingDown: now() < retryAfter }),
    async reserve(count: number): Promise<string[]> {
      if (!Number.isInteger(count) || count < 1 || count > 64) throw new Error('Reserve between 1 and 64 IDs.')
      const ids = new Array<string>(count)
      const seen = new Set<string>()
      let cursor = 0
      await Promise.all(
        Array.from({ length: Math.min(4, count) }, async () => {
          while (cursor < count) {
            const index = cursor++
            let id = await generate()
            // A broken upstream must never give two new records the same identifier.
            if (seen.has(id)) id = local()
            seen.add(id)
            ids[index] = id
          }
        }),
      )
      return ids
    },
  }
}

export const ids = createIdGenerator({ username: process.env.HEPGG_ID_USERNAME, token: process.env.HEPGG_ID_TOKEN })
