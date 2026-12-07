import { Server } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type SystemHealthOptions = { integrationId: string; showStorage: boolean }

export const systemHealthWidget = defineWidget<SystemHealthOptions>({
  kind: 'system-health',
  name: 'System health',
  description: 'CPU, memory, storage and uptime for each host (Proxmox)',
  icon: Server,
  category: 'Homelab',
  defaultSize: { w: 4, h: 3 },
  minSize: { w: 2, h: 2 },
  needsServer: true,
  defaults: { integrationId: '', showStorage: true },
  options: [
    { key: 'integrationId', label: 'Integration', type: 'integration', capability: 'health' },
    { key: 'showStorage', label: 'Show storage', type: 'switch' },
  ],
  component: load(() => import('./SystemHealthWidget'), 'SystemHealthWidget'),
})
