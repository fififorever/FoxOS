import type { IntegrationKind } from '../../../shared/widgets.ts'
import { proxmox } from './proxmox.ts'
import type { Adapter } from './types.ts'

export const ADAPTERS: Record<IntegrationKind, Adapter> = { proxmox }
