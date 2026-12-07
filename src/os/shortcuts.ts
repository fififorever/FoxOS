import { useEffect } from 'react'
import { launchApp } from './launch'
import { useContextMenu } from './ui/contextMenu'
import { useShell } from './ui/shell'
import { useWindows, type WindowMode } from './windows/store'

type Shortcut = {
  keys: string
  description: string
  matches: (e: KeyboardEvent) => boolean
  run: () => void
}

const mod = (e: KeyboardEvent) => e.ctrlKey || e.metaKey

function withFocused(action: (id: string) => void) {
  return () => {
    const id = useWindows.getState().focusedId
    if (id) action(id)
  }
}

const snap = (mode: WindowMode) => withFocused((id) => useWindows.getState().setMode(id, mode))

/** Global keyboard shortcuts. Listed in Settings > System. */
export const SHORTCUTS: Shortcut[] = [
  {
    keys: 'Ctrl + Space',
    description: 'Open the launcher',
    matches: (e) => mod(e) && e.code === 'Space',
    run: () => useShell.getState().toggle('launcher'),
  },
  {
    keys: 'Ctrl + K',
    description: 'Open command palette',
    matches: (e) => mod(e) && !e.altKey && e.key.toLowerCase() === 'k',
    run: () => useShell.getState().toggle('search'),
  },
  {
    keys: 'Ctrl + Alt + T',
    description: 'Open Terminal',
    matches: (e) => mod(e) && e.altKey && e.code === 'KeyT',
    run: () => launchApp('terminal'),
  },
  {
    keys: 'Ctrl + Alt + E',
    description: 'Open Files',
    matches: (e) => mod(e) && e.altKey && e.code === 'KeyE',
    run: () => launchApp('files'),
  },
  {
    keys: 'Ctrl + Alt + N',
    description: 'Open Notes',
    matches: (e) => mod(e) && e.altKey && e.code === 'KeyN',
    run: () => launchApp('notes'),
  },
  {
    keys: 'Ctrl + Alt + S',
    description: 'Open Settings',
    matches: (e) => mod(e) && e.altKey && e.code === 'KeyS',
    run: () => launchApp('settings'),
  },
  {
    keys: 'Ctrl + Alt + D',
    description: 'Show desktop',
    matches: (e) => mod(e) && e.altKey && e.code === 'KeyD',
    run: () => useWindows.getState().minimizeAll(),
  },
  {
    keys: 'Alt + F4  /  Ctrl + Alt + W',
    description: 'Close the active window',
    matches: (e) => (e.altKey && e.key === 'F4') || (mod(e) && e.altKey && e.code === 'KeyW'),
    run: withFocused((id) => void useWindows.getState().requestClose(id)),
  },
  {
    keys: 'Ctrl + Alt + ←',
    description: 'Snap window left',
    matches: (e) => mod(e) && e.altKey && e.key === 'ArrowLeft',
    run: snap('snap-left'),
  },
  {
    keys: 'Ctrl + Alt + →',
    description: 'Snap window right',
    matches: (e) => mod(e) && e.altKey && e.key === 'ArrowRight',
    run: snap('snap-right'),
  },
  {
    keys: 'Ctrl + Alt + ↑',
    description: 'Maximize / restore window',
    matches: (e) => mod(e) && e.altKey && e.key === 'ArrowUp',
    run: withFocused((id) => useWindows.getState().toggleMaximize(id)),
  },
  {
    keys: 'Ctrl + Alt + ↓',
    description: 'Minimize window',
    matches: (e) => mod(e) && e.altKey && e.key === 'ArrowDown',
    run: withFocused((id) => useWindows.getState().minimize(id)),
  },
  {
    keys: 'Alt + `',
    description: 'Switch to the next window',
    matches: (e) => e.altKey && e.code === 'Backquote',
    run: () => useWindows.getState().cycle(),
  },
]

/** Installs the global shortcut listener, plus "tap the Meta key" to open the launcher. */
export function useGlobalShortcuts() {
  useEffect(() => {
    let metaAlone = false
    const onKeyDown = (e: KeyboardEvent) => {
      metaAlone = e.key === 'Meta' && !e.repeat
      const shortcut = SHORTCUTS.find((s) => s.matches(e))
      if (!shortcut) return
      e.preventDefault()
      e.stopPropagation()
      useContextMenu.getState().close()
      shortcut.run()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Meta' && metaAlone) useShell.getState().toggle('launcher')
      metaAlone = false
    }
    const onPointerDown = () => (metaAlone = false)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [])
}
