import { create } from 'zustand'

type Overlay = 'launcher' | 'search' | null

/** Which shell-level overlay (launcher, global search) is open. Only one at a time. */
export const useShell = create<{
  overlay: Overlay
  toggle: (overlay: Exclude<Overlay, null>) => void
  close: () => void
}>((set, get) => ({
  overlay: null,
  toggle: (overlay) => set({ overlay: get().overlay === overlay ? null : overlay }),
  close: () => set({ overlay: null }),
}))
