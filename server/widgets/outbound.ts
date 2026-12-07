import { Agent, fetch, type Response } from 'undici'
import { assertPublicHttpsUrl, BlockedUrlError } from '../care/ssrf.ts'
import { isSuperuser } from '../auth.ts'
import * as db from '../db.ts'

/** Accepts self-signed certificates; only used when an integration opts in. */
const insecureAgent = new Agent({ connect: { rejectUnauthorized: false } })

export class OutboundError extends Error {}

type Options = {
  userId: string
  method?: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE'
  body?: string
  redirect?: 'error'
  signal?: AbortSignal
  headers?: Record<string, string>
  insecureTls?: boolean
  timeoutMs?: number
}

/** Superusers may reach private and LAN hosts; everyone else is limited to public https. */
export const isPrivileged = async (userId: string) => isSuperuser(await db.findUserById(userId))

/**
 * Every request a widget makes on a user's behalf. Superusers may reach any http(s) host,
 * including the LAN; other accounts only reach public https hosts and never follow redirects,
 * so they cannot use the server to probe its private network.
 */
export async function outboundFetch(rawUrl: string, options: Options): Promise<Response> {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new OutboundError('That is not a valid URL.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new OutboundError('Only http and https URLs are supported.')
  const owner = await isPrivileged(options.userId)
  if (!owner) {
    try {
      await assertPublicHttpsUrl(url.href)
    } catch (error) {
      if (error instanceof BlockedUrlError)
        throw new OutboundError(`${error.message}. Only superusers can reach private or LAN hosts.`)
      throw error
    }
  }
  try {
    return await fetch(url, {
      method: options.method ?? 'GET',
      headers: { 'User-Agent': 'FoxOS-Widgets', ...options.headers },
      body: options.body,
      redirect: options.redirect ?? (owner ? 'follow' : 'error'),
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs ?? 10_000)])
        : AbortSignal.timeout(options.timeoutMs ?? 10_000),
      dispatcher: options.insecureTls ? insecureAgent : undefined,
    })
  } catch (error) {
    throw new OutboundError(describeFetchError(error, url.host))
  }
}

function describeFetchError(error: unknown, host: string): string {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
    return `${host} did not answer in time.`
  const code = (error as { cause?: { code?: string } })?.cause?.code ?? ''
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code))
    return `${host} has a certificate FoxOS does not trust (${code}). Turn on "Allow self-signed certificate" if this is expected.`
  if (code === 'ECONNREFUSED') return `${host} refused the connection.`
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `${host} could not be resolved.`
  if (code === 'UND_ERR_CONNECT_TIMEOUT') return `Connecting to ${host} timed out.`
  return `${host} could not be reached${code ? ` (${code})` : ''}.`
}

/** Reads a body, refusing anything larger than `maxBytes`. */
export async function readBytesCapped(response: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > maxBytes) {
    await response.body?.cancel()
    throw new OutboundError('The response is too large.')
  }
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > maxBytes) throw new OutboundError('The response is too large.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export const readTextCapped = async (response: Response, maxBytes: number) =>
  (await readBytesCapped(response, maxBytes)).toString('utf8')

/** Shares one in-flight or recent lookup between requests, like server/git.ts. */
export function createCache(ttlMs: number) {
  const entries = new Map<string, { at: number; data: Promise<unknown> }>()
  return {
    get<T>(key: string, load: () => Promise<T>): Promise<T> {
      const hit = entries.get(key)
      if (hit && Date.now() - hit.at < ttlMs) return hit.data as Promise<T>
      // Drop expired entries now and then so the map can't grow without bound.
      if (entries.size > 500) for (const [k, v] of entries) if (Date.now() - v.at >= ttlMs) entries.delete(k)
      const data = load()
      entries.set(key, { at: Date.now(), data })
      data.catch(() => entries.delete(key))
      return data
    },
    deletePrefix(prefix: string) {
      for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key)
    },
  }
}
