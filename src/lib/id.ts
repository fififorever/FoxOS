import { isUuid } from '@shared/ids'

/** A memory-only pool: IDs are consumed once, never shared or replayed across browser tabs. */
export function createIdPool(reserve: (count: number) => Promise<string[]>, now = Date.now) {
  const queued: string[] = []
  let loading: Promise<void> | null = null
  let retryAfter = 0
  const refill = (target = 32): Promise<void> => {
    if (loading) return loading
    if (queued.length >= target || now() < retryAfter) return Promise.resolve()
    loading = reserve(target - queued.length)
      .then((ids) => {
        if (!ids.every(isUuid) || new Set(ids.map((id) => id.toLowerCase())).size !== ids.length)
          throw new Error('Invalid ID reservation')
        queued.push(...ids.map((id) => id.toLowerCase()))
      })
      .catch(() => {
        retryAfter = now() + 30_000
      })
      .finally(() => {
        loading = null
      })
    return loading
  }
  return {
    refill,
    take: () => {
      const id = queued.pop()
      if (queued.length <= 8) void refill()
      return id
    },
  }
}

let pool: ReturnType<typeof createIdPool> | null = null

/** Called at server-backed boot before the filesystem, records, or window session create IDs. */
export async function initializeIds(): Promise<void> {
  pool = createIdPool(async (count) => {
    const response = await fetch('/api/ids/reserve', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count }),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new Error('ID reservation unavailable')
    const body = (await response.json()) as { ids: string[] }
    return body.ids
  })
  await pool.refill(16)
}

/** Use a reserved HEP.gg ID; offline or depleted pools fall back to a standard local UUID. */
export function uid(): string {
  const reserved = pool?.take()
  if (reserved) return reserved
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
