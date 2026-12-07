import type { GuestsSnapshot, HealthSnapshot, IntegrationKind } from '../../../shared/widgets.ts'

export type AdapterContext = {
  userId: string
  /** Base URL without a trailing slash. */
  url: string
  insecureTls: boolean
  secrets: Record<string, string>
}

/** One per integration kind. Capabilities match INTEGRATION_DEFS in shared/widgets.ts. */
export type Adapter = {
  kind: IntegrationKind
  /** Resolves to a short human description of what was reached, or throws. */
  test: (ctx: AdapterContext) => Promise<string>
  health?: (ctx: AdapterContext) => Promise<HealthSnapshot>
  guests?: (ctx: AdapterContext) => Promise<GuestsSnapshot>
}
