import { Boxes } from 'lucide-react'
import { load } from '../load'
import { defineWidget } from '../types'

export type GuestsOptions = { integrationId: string; type: 'all' | 'vm' | 'lxc'; show: 'all' | 'running' }

export const proxmoxGuestsWidget = defineWidget<GuestsOptions>({
  kind: 'proxmox-guests',
  name: 'VMs & containers',
  description: 'Every Proxmox VM and LXC container: running or stopped, CPU and memory',
  icon: Boxes,
  category: 'Homelab',
  defaultSize: { w: 3, h: 4 },
  minSize: { w: 2, h: 2 },
  needsServer: true,
  defaults: { integrationId: '', type: 'all', show: 'all' },
  options: [
    { key: 'integrationId', label: 'Integration', type: 'integration', capability: 'guests' },
    {
      key: 'type',
      label: 'Type',
      type: 'select',
      choices: [
        { value: 'all', label: 'VMs and containers' },
        { value: 'vm', label: 'VMs only' },
        { value: 'lxc', label: 'Containers only' },
      ],
    },
    {
      key: 'show',
      label: 'Show',
      type: 'select',
      choices: [
        { value: 'all', label: 'Running and stopped' },
        { value: 'running', label: 'Running only' },
      ],
    },
  ],
  component: load(() => import('./GuestsWidget'), 'GuestsWidget'),
})
