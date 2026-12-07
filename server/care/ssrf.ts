// SSRF guard for user-supplied outbound URLs (Discord webhooks).
//
// A user fully controls their `discordWebhookUrl`, and both the API's
// /users/me/test-notification route and the background worker POST to it.
// Without this guard a user could point the URL at loopback, an RFC1918
// address, or the cloud metadata endpoint (169.254.169.254) and make the
// server issue requests into its own private network — and read back up to
// ~200 chars of the response through the surfaced error message.
//
// Defense: require https, and refuse to send to any host that resolves to a
// private, loopback, link-local, or otherwise special-use IP address. All
// resolved addresses are checked (a hostname with several A/AAAA records is
// only allowed if every one of them is public).
//
// Residual risk: a DNS-rebinding attacker could return a public address to
// this lookup and a private one to the subsequent fetch. That is a
// significantly more advanced attack; blocking literal/resolved private
// destinations closes the realistic SSRF paths for this app.

import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BlockedUrlError'
  }
}

// --- IPv4 -------------------------------------------------------------------

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const octet = Number(part)
    if (octet > 255) return null
    value = value * 256 + octet
  }
  return value >>> 0
}

function inCidr(ipInt: number, base: string, maskBits: number): boolean {
  const baseInt = ipv4ToInt(base)
  if (baseInt === null) return false
  const mask = maskBits === 0 ? 0 : (0xffffffff << (32 - maskBits)) >>> 0
  return (ipInt & mask) === (baseInt & mask)
}

// RFC 1918 / 5735 / 6598 / 3927 etc. — everything not routable on the
// public internet, plus test/benchmark/multicast/reserved space.
const BLOCKED_IPV4: Array<[string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, incl. cloud metadata 169.254.169.254
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved / 255.255.255.255
]

function isBlockedIpv4(ip: string): boolean {
  const ipInt = ipv4ToInt(ip)
  if (ipInt === null) return true // unparseable -> refuse
  return BLOCKED_IPV4.some(([base, bits]) => inCidr(ipInt, base, bits))
}

// --- IPv6 -------------------------------------------------------------------

function isBlockedIpv6(ip: string): boolean {
  const addr = ip.toLowerCase()

  // IPv4-mapped / -embedded forms (::ffff:1.2.3.4, ::1.2.3.4, 64:ff9b::1.2.3.4)
  const lastColon = addr.lastIndexOf(':')
  const tail = addr.slice(lastColon + 1)
  if (tail.includes('.')) {
    return isBlockedIpv4(tail)
  }

  if (addr === '::1' || addr === '::') return true // loopback / unspecified
  if (addr.startsWith('fc') || addr.startsWith('fd')) return true // fc00::/7 ULA
  if (addr.startsWith('fe8') || addr.startsWith('fe9') || addr.startsWith('fea') || addr.startsWith('feb')) {
    return true // fe80::/10 link-local
  }
  if (addr.startsWith('64:ff9b:')) return true // NAT64 (embeds IPv4)
  if (addr.startsWith('ff')) return true // ff00::/8 multicast
  return false
}

/** True if a raw IP literal (v4 or v6) points at a non-public destination. */
export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip)
  if (family === 4) return isBlockedIpv4(ip)
  if (family === 6) return isBlockedIpv6(ip)
  return true // not a valid IP literal -> refuse
}

// --- hostnames --------------------------------------------------------------

const BLOCKED_HOST_SUFFIXES = ['.local', '.internal', '.lan', '.home.arpa', '.localhost']

/**
 * Synchronous, DNS-free check for schema-time validation: catches obvious
 * internal targets (localhost, private IP literals, reserved TLDs) without a
 * network round-trip. The authoritative check is {@link assertPublicHttpsUrl}.
 */
export function isObviouslyInternalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost') return true
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true
  if (isIP(host) && isBlockedIp(host)) return true
  return false
}

/**
 * Full guard used immediately before an outbound request. Requires https,
 * rejects obviously-internal hosts, then resolves the hostname and rejects if
 * any resolved address is non-public. Returns the parsed URL on success.
 */
export async function assertPublicHttpsUrl(rawUrl: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new BlockedUrlError('Invalid URL')
  }

  if (url.protocol !== 'https:') {
    throw new BlockedUrlError('Only https URLs are allowed')
  }

  const host = url.hostname.replace(/^\[|\]$/g, '')

  if (isObviouslyInternalHost(url.hostname)) {
    throw new BlockedUrlError('URL host is not permitted')
  }

  // An IP literal was already vetted by isObviouslyInternalHost above; a
  // hostname needs resolving so we can reject records that point inward.
  if (isIP(host) === 0) {
    let records: Array<{ address: string }>
    try {
      records = await lookup(host, { all: true })
    } catch {
      throw new BlockedUrlError('URL host could not be resolved')
    }
    if (records.length === 0 || records.some((record) => isBlockedIp(record.address))) {
      throw new BlockedUrlError('URL host resolves to a non-public address')
    }
  }

  return url
}
