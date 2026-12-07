import { OutboundError, outboundFetch, readBytesCapped, readTextCapped } from './outbound.ts'

export type Icon = { type: string; body: Buffer }

const PAGE_MAX_BYTES = 512 * 1024
const ICON_MAX_BYTES = 256 * 1024

/** Attributes of every <link> tag. Good enough for <head> markup; no full HTML parser needed. */
function linkTags(html: string): Record<string, string>[] {
  const end = html.search(/<\/head>/i)
  const head = end > 0 ? html.slice(0, end) : html
  return Array.from(head.matchAll(/<link\b[^>]*>/gi), ([tag]) => {
    const attrs: Record<string, string> = {}
    for (const m of tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
      attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ''
    return attrs
  })
}

/** Best candidates first: crisp SVG, then sized PNG icons near 32px, then touch icons. */
function iconCandidates(html: string, base: string): string[] {
  const scored: { href: string; score: number }[] = []
  for (const link of linkTags(html)) {
    const rel = (link.rel ?? '').toLowerCase().split(/\s+/)
    if (!link.href || !(rel.includes('icon') || rel.includes('apple-touch-icon'))) continue
    let href: string
    try {
      href = new URL(link.href, base).href
    } catch {
      continue
    }
    const size = Number((link.sizes ?? '').split(/[x\s]/i)[0]) || 0
    const svg = /svg/i.test(link.type ?? '') || /\.svg(\?|$)/i.test(href)
    const score = svg ? 0 : rel.includes('apple-touch-icon') ? 50 : size ? Math.abs(size - 32) / 4 : 20
    scored.push({ href, score })
  }
  return scored.sort((a, b) => a.score - b.score).map((c) => c.href)
}

/** Trusts the bytes over the header: plenty of servers send favicon.ico as text/plain or octet-stream. */
function sniff(body: Buffer, declared: string): string | null {
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (body.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0]))) return 'image/x-icon'
  if (body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  if (body.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif'
  if (body.subarray(0, 4).toString('latin1') === 'RIFF' && body.subarray(8, 12).toString('latin1') === 'WEBP')
    return 'image/webp'
  if (/<svg[\s>]/i.test(body.subarray(0, 1024).toString('utf8'))) return 'image/svg+xml'
  return declared.startsWith('image/') && !declared.includes('svg') ? declared : null
}

function fromDataUri(uri: string): Icon | null {
  const match = /^data:(image\/[\w.+-]+)(;base64)?,(.*)$/is.exec(uri)
  if (!match) return null
  const body = match[2] ? Buffer.from(match[3], 'base64') : Buffer.from(decodeURIComponent(match[3]))
  return body.length <= ICON_MAX_BYTES ? { type: sniff(body, match[1]) ?? match[1], body } : null
}

async function fetchIcon(userId: string, href: string): Promise<Icon | null> {
  if (href.startsWith('data:')) return fromDataUri(href)
  try {
    const response = await outboundFetch(href, { userId, timeoutMs: 6_000, headers: { Accept: 'image/*' } })
    if (!response.ok) {
      await response.body?.cancel()
      return null
    }
    const body = await readBytesCapped(response, ICON_MAX_BYTES)
    const type = sniff(body, response.headers.get('content-type') ?? '')
    return type && body.length > 0 ? { type, body } : null
  } catch {
    return null
  }
}

/** The icon a site declares in its HTML, falling back to /favicon.ico. Null when there is none. */
export async function findFavicon(userId: string, pageUrl: string): Promise<Icon | null> {
  let base = pageUrl
  let candidates: string[] = []
  try {
    const response = await outboundFetch(pageUrl, { userId, timeoutMs: 6_000, headers: { Accept: 'text/html' } })
    base = response.url || pageUrl
    if (response.ok && (response.headers.get('content-type') ?? '').includes('html'))
      candidates = iconCandidates(await readTextCapped(response, PAGE_MAX_BYTES), base)
    else await response.body?.cancel()
  } catch (error) {
    // Blocked URLs stay blocked; an unreachable page can still have a reachable /favicon.ico.
    if (error instanceof OutboundError && /superusers can reach/.test(error.message)) throw error
  }
  candidates.push(new URL('/favicon.ico', base).href)
  for (const href of [...new Set(candidates)].slice(0, 5)) {
    const icon = await fetchIcon(userId, href)
    if (icon) return icon
  }
  return null
}
