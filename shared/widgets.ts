/** Desktop widgets: a placed instance of a widget kind, with its options and grid geometry (in cells). */
export type WidgetRecord = {
  id: string
  created: number
  modified: number
  kind: string
  options: Record<string, unknown>
  x: number
  y: number
  w: number
  h: number
  /** Grid on which this position was last arranged. */
  layoutGrid?: { cols: number; rows: number }
}

// ---- integrations ------------------------------------------------------------

export const INTEGRATION_KINDS = ['proxmox'] as const
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number]

export const isIntegrationKind = (value: unknown): value is IntegrationKind =>
  (INTEGRATION_KINDS as readonly unknown[]).includes(value)

/** What the browser may know about an integration. Secret values never leave the server. */
export type IntegrationSummary = {
  id: string
  kind: IntegrationKind
  name: string
  url: string
  insecureTls: boolean
  /** Which secrets are stored, so the form can show "saved" instead of a value. */
  secretKeys: string[]
}

/** Create or update. Omitted or blank secrets keep the stored value. */
export type IntegrationInput = {
  kind: IntegrationKind
  name: string
  url: string
  insecureTls: boolean
  secrets: Record<string, string>
}

export type IntegrationsStatus = {
  /** False when the server has no WIDGET_SECRET_KEY, so nothing can be stored. */
  available: boolean
  /** Superusers may reach private and LAN hosts; everyone else is limited to public https. */
  owner: boolean
  error?: string
}

export type IntegrationTestResult = { ok: boolean; message: string }

/** Normalized host health, returned by every health-capable adapter. */
export type HealthSnapshot = {
  hosts: HostHealth[]
  fetchedAt: number
}

export type HostHealth = {
  name: string
  online: boolean
  /** 0..1 */
  cpu: number
  cores: number
  memUsed: number
  memTotal: number
  uptime: number
  disks: { name: string; used: number; total: number }[]
}

export type GuestState = {
  id: string
  name: string
  type: 'vm' | 'lxc'
  node: string
  running: boolean
  /** 0..1 */
  cpu: number
  memUsed: number
  memTotal: number
  uptime: number
}

export type GuestsSnapshot = {
  guests: GuestState[]
  fetchedAt: number
}

// ---- simple proxies ----------------------------------------------------------

export type FeedResult = { xml: string; fetchedAt: number }

export type PingResult = { url: string; ok: boolean; status: number | null; ms: number | null; error?: string }

// ---- integration catalog -----------------------------------------------------

export type IntegrationCapability = 'health' | 'guests'

export type IntegrationDef = {
  name: string
  description: string
  urlPlaceholder: string
  secrets: { key: string; label: string; placeholder?: string; hint?: string }[]
  capabilities: IntegrationCapability[]
}

/** Shown in the Widgets app; the server keeps the adapters (server/widgets/integrations). */
export const INTEGRATION_DEFS: Record<IntegrationKind, IntegrationDef> = {
  proxmox: {
    name: 'Proxmox VE',
    description:
      'Node health, storage and the state of every VM and container. A token with the PVEAuditor role is enough.',
    urlPlaceholder: 'https://pve.example.com:8006',
    secrets: [
      { key: 'tokenId', label: 'API token ID', placeholder: 'user@realm!tokenname' },
      { key: 'tokenSecret', label: 'API token secret', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' },
    ],
    capabilities: ['health', 'guests'],
  },
}
