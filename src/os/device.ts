import { useSyncExternalStore } from 'react'

/** How this device shows FoxOS. Kept per device in localStorage: synced settings would flip every device. */
export type LayoutPreference = 'auto' | 'desktop' | 'mobile'
export type LayoutMode = 'desktop' | 'mobile'

const KEY = 'foxos.layout'
const PHONE_QUERY = '(pointer: coarse) and (max-width: 900px)'
const listeners = new Set<() => void>()

export function layoutPreference(): LayoutPreference {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
  return saved === 'desktop' || saved === 'mobile' ? saved : 'auto'
}

/** Phones and other small touch screens get the mobile shell unless the user chose otherwise. */
export function layoutMode(): LayoutMode {
  const pref = layoutPreference()
  if (pref !== 'auto') return pref
  return typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches ? 'mobile' : 'desktop'
}

export const isMobileLayout = () => layoutMode() === 'mobile'

export function setLayoutPreference(pref: LayoutPreference) {
  if (pref === 'auto') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, pref)
  for (const fn of listeners) fn()
}

/**
 * The layout is decided at load: switching shells means a different window model, so a change
 * of preference reloads rather than swapping shells under open apps.
 */
export function useLayoutPreference(): LayoutPreference {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    layoutPreference,
    () => 'auto',
  )
}
