import type { LucideIcon } from 'lucide-react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { create } from 'zustand'

export type MenuItem =
  | {
      label: string
      icon?: LucideIcon
      shortcut?: string
      disabled?: boolean
      danger?: boolean
      checked?: boolean
      action: () => void
    }
  | { separator: true }

type ContextMenuState = {
  menu: { x: number; y: number; items: MenuItem[] } | null
  open: (x: number, y: number, items: MenuItem[]) => void
  close: () => void
}

export const useContextMenu = create<ContextMenuState>((set) => ({
  menu: null,
  open: (x, y, items) => set({ menu: { x, y, items } }),
  close: () => set({ menu: null }),
}))

export const separator: MenuItem = { separator: true }

/** Handler factory for onContextMenu props. */
export function contextMenuHandler(items: () => MenuItem[]) {
  return (event: ReactMouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    useContextMenu.getState().open(event.clientX, event.clientY, items())
  }
}
