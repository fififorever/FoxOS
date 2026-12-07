import { createContext, useContext, useEffect } from 'react'
import { useWindows } from './store'

export const WindowContext = createContext<string | null>(null)
export const AppTitleContext = createContext<string | null>(null)

export function useWindowId(): string {
  const id = useContext(WindowContext)
  if (!id) throw new Error('useWindowId must be used inside an app window')
  return id
}

/** Sets the title shown in the window's title bar and the taskbar tooltip. */
export function useWindowTitle(title: string): void {
  const id = useWindowId()
  const appTitle = useContext(AppTitleContext)
  const detail = appTitle && title.endsWith(` · ${appTitle}`) ? title.slice(0, -(appTitle.length + 3)) : title
  const displayTitle = appTitle && detail !== appTitle ? `${appTitle} · ${detail}` : detail
  useEffect(() => useWindows.getState().setTitle(id, displayTitle), [id, displayTitle])
}

export function useIsFocusedWindow(): boolean {
  const id = useWindowId()
  return useWindows((s) => s.focusedId === id)
}
