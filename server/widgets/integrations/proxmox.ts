import type { GuestState, HostHealth } from '../../../shared/widgets.ts'
import { OutboundError, outboundFetch } from '../outbound.ts'
import type { Adapter, AdapterContext } from './types.ts'

type Resource = {
  type: 'node' | 'qemu' | 'lxc' | 'storage' | string
  id: string
  node?: string
  status?: string
  name?: string
  vmid?: number
  template?: number
  storage?: string
  shared?: number
  cpu?: number
  maxcpu?: number
  mem?: number
  maxmem?: number
  disk?: number
  maxdisk?: number
  uptime?: number
}

/** Accepts the host with or without the /api2/json suffix. */
const apiBase = (url: string) => url.replace(/\/+$/, '').replace(/\/api2\/json$/, '')

async function pve<T>(ctx: AdapterContext, path: string): Promise<T> {
  const { tokenId = '', tokenSecret = '' } = ctx.secrets
  if (!tokenId || !tokenSecret) throw new OutboundError('Add the API token ID and secret.')
  const response = await outboundFetch(`${apiBase(ctx.url)}/api2/json${path}`, {
    userId: ctx.userId,
    insecureTls: ctx.insecureTls,
    headers: { Authorization: `PVEAPIToken=${tokenId}=${tokenSecret}`, Accept: 'application/json' },
  })
  if (response.status === 401) throw new OutboundError('Proxmox rejected the API token.')
  if (response.status === 403)
    throw new OutboundError('The API token lacks permission. Give it the PVEAuditor role on /.')
  if (!response.ok) throw new OutboundError(`Proxmox answered ${response.status}.`)
  const body = (await response.json()) as { data: T }
  return body.data
}

const resources = (ctx: AdapterContext) => pve<Resource[]>(ctx, '/cluster/resources')

export const proxmox: Adapter = {
  kind: 'proxmox',
  test: async (ctx) => {
    const version = await pve<{ version: string }>(ctx, '/version')
    const nodes = (await resources(ctx)).filter((r) => r.type === 'node')
    return `Connected to Proxmox VE ${version.version}, ${nodes.length} node${nodes.length === 1 ? '' : 's'} visible.`
  },
  health: async (ctx) => {
    const all = await resources(ctx)
    const hosts: HostHealth[] = all
      .filter((r) => r.type === 'node')
      .map((n) => ({
        name: n.node ?? n.id,
        online: n.status === 'online',
        cpu: n.cpu ?? 0,
        cores: n.maxcpu ?? 0,
        memUsed: n.mem ?? 0,
        memTotal: n.maxmem ?? 0,
        uptime: n.uptime ?? 0,
        disks: all
          .filter((s) => s.type === 'storage' && s.node === n.node && s.status === 'available' && (s.maxdisk ?? 0) > 0)
          .map((s) => ({ name: s.storage ?? s.id, used: s.disk ?? 0, total: s.maxdisk ?? 0 })),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
    return { hosts, fetchedAt: Date.now() }
  },
  guests: async (ctx) => {
    const guests: GuestState[] = (await resources(ctx))
      .filter((r) => (r.type === 'qemu' || r.type === 'lxc') && !r.template)
      .map((g) => ({
        id: g.id,
        name: g.name ?? String(g.vmid),
        type: g.type === 'qemu' ? ('vm' as const) : ('lxc' as const),
        node: g.node ?? '',
        running: g.status === 'running',
        cpu: g.cpu ?? 0,
        memUsed: g.mem ?? 0,
        memTotal: g.maxmem ?? 0,
        uptime: g.uptime ?? 0,
      }))
      .sort((a, b) => Number(b.running) - Number(a.running) || a.name.localeCompare(b.name))
    return { guests, fetchedAt: Date.now() }
  },
}
