import { create } from 'zustand'
import { uid } from '@/lib/id'
import { getApp, isAppAvailable } from '../apps/registry'
import type { AppParams, Size } from '../apps/types'
import { kvGet, kvSet } from '../kv'
import { getSettings } from '../settings/store'
import { canonicalAppId, resolveAppLaunch } from '@shared/apps'

export type Bounds = { x: number; y: number; width: number; height: number }
export type WindowMode = 'normal' | 'maximized' | 'snap-left' | 'snap-right'

export type WindowState = {
  id: string
  appId: string
  title: string
  /** Bounds in "normal" mode; maximized/snapped bounds are derived from the work area. */
  bounds: Bounds
  mode: WindowMode
  minimized: boolean
  z: number
  params: AppParams
}

export type PersistedWindow = Pick<WindowState, 'appId' | 'bounds' | 'mode' | 'minimized' | 'params' | 'title'>

/** Minimum part of a window that must stay on screen so it can always be grabbed. */
const GRAB_MARGIN = 96
const CASCADE = 28
const SESSION_KEY = 'session.windows'
const BOUNDS_KEY = (appId: string) => `windowBounds.${appId}`
const RECENT_KEY = 'recentApps'

export function taskbarReserve(): number {
  return getSettings().taskbarStyle === 'floating' ? 72 : 52
}

export function workArea(): Size {
  return { width: window.innerWidth, height: Math.max(200, window.innerHeight - taskbarReserve()) }
}

/** Actual on-screen bounds for a window, taking maximize/snap into account. */
export function effectiveBounds(win: WindowState, area: Size): Bounds {
  switch (win.mode) {
    case 'maximized':
      return { x: 0, y: 0, width: area.width, height: area.height }
    case 'snap-left':
      return { x: 0, y: 0, width: Math.floor(area.width / 2), height: area.height }
    case 'snap-right':
      return { x: Math.floor(area.width / 2), y: 0, width: Math.ceil(area.width / 2), height: area.height }
    default:
      return win.bounds
  }
}

export function clampBounds(bounds: Bounds, minSize: Size, area: Size = workArea()): Bounds {
  const width = Math.max(minSize.width, Math.min(bounds.width, area.width))
  const height = Math.max(minSize.height, Math.min(bounds.height, area.height))
  const x = Math.min(Math.max(bounds.x, GRAB_MARGIN - width), area.width - GRAB_MARGIN)
  const y = Math.min(Math.max(bounds.y, 0), area.height - 40)
  return { x, y, width, height }
}

type WindowManagerState = {
  windows: WindowState[]
  focusedId: string | null
  topZ: number
  /** Live work-area size, updated on browser resize. */
  area: Size

  launch: (appId: string, params?: AppParams) => string | null
  /** Force-closes a window. */
  close: (id: string) => void
  /** Closes a window unless its app's close guard objects (e.g. unsaved changes). */
  requestClose: (id: string) => Promise<void>
  focus: (id: string) => void
  minimize: (id: string) => void
  restore: (id: string) => void
  toggleMaximize: (id: string) => void
  setMode: (id: string, mode: WindowMode) => void
  setBounds: (id: string, bounds: Bounds) => void
  setTitle: (id: string, title: string) => void
  updateParams: (id: string, params: AppParams, replace?: boolean) => void
  /** Taskbar behaviour: focus, restore, or minimize if already focused. */
  activateFromTaskbar: (appId: string) => void
  minimizeAll: () => void
  cycle: () => void
  closeAll: () => void
  setArea: (area: Size) => void
  restoreSession: () => void
}

type CloseGuard = () => Promise<boolean> | boolean
const closeGuards = new Map<string, CloseGuard>()

/** Lets an app veto closing its window (return false to keep it open). */
export function setCloseGuard(id: string, guard: CloseGuard | null) {
  if (guard) closeGuards.set(id, guard)
  else closeGuards.delete(id)
}

/** Use the same unsaved-change protection when navigating away from an editor. */
export async function canLeaveWindow(id: string): Promise<boolean> {
  return (await closeGuards.get(id)?.()) ?? true
}

function topVisible(windows: WindowState[]): WindowState | undefined {
  return windows.filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0]
}

function rememberRecent(appId: string) {
  const recent = kvGet<string[]>(RECENT_KEY, []).filter((id) => id !== appId)
  kvSet(RECENT_KEY, [appId, ...recent].slice(0, 8))
}

export function recentApps(): string[] {
  return [...new Set(kvGet<string[]>(RECENT_KEY, []).map(canonicalAppId))]
}

export const useWindows = create<WindowManagerState>((set, get) => {
  const patch = (id: string, change: Partial<WindowState> | ((w: WindowState) => Partial<WindowState>)) =>
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, ...(typeof change === 'function' ? change(w) : change) } : w,
      ),
    }))

  const initialBounds = (appId: string): Bounds => {
    const app = getApp(appId)!
    const area = get().area
    const remembered = kvGet<Bounds | null>(BOUNDS_KEY(appId), null)
    const open = get().windows.filter((w) => w.appId === appId).length
    const base: Bounds = remembered ?? {
      width: Math.min(app.defaultSize.width, area.width - 40),
      height: Math.min(app.defaultSize.height, area.height - 40),
      x: Math.round((area.width - app.defaultSize.width) / 2),
      y: Math.max(16, Math.round((area.height - app.defaultSize.height) / 2.4)),
    }
    // Cascade further windows of the same app so they don't stack exactly.
    const shifted = { ...base, x: base.x + open * CASCADE, y: base.y + open * CASCADE }
    return clampBounds(shifted, app.minSize, area)
  }

  return {
    windows: [],
    focusedId: null,
    topZ: 1,
    area: workArea(),

    launch: (requestedId, requestedParams = {}) => {
      const source = getApp(requestedId)
      if (!source || !isAppAvailable(source)) return null
      const { appId, params } = resolveAppLaunch(requestedId, requestedParams)
      const app = getApp(appId)
      if (!app || !isAppAvailable(app)) return null
      rememberRecent(appId)
      if (app.singleInstance) {
        const existing = get().windows.find((w) => w.appId === appId)
        if (existing) {
          const navigate = () => {
            const sameSection = existing.params.section === params.section
            patch(existing.id, { params: sameSection ? { ...existing.params, ...params } : params, minimized: false })
            get().focus(existing.id)
          }
          if (closeGuards.has(existing.id))
            void canLeaveWindow(existing.id).then((allowed) => {
              if (allowed) navigate()
            })
          else navigate()
          return existing.id
        }
      }
      const id = uid()
      const z = get().topZ + 1
      const win: WindowState = {
        id,
        appId,
        title: app.name,
        bounds: initialBounds(appId),
        mode: 'normal',
        minimized: false,
        z,
        params,
      }
      set((s) => ({ windows: [...s.windows, win], focusedId: id, topZ: z }))
      return id
    },

    close: (id) => {
      const win = get().windows.find((w) => w.id === id)
      if (!win) return
      kvSet(BOUNDS_KEY(win.appId), win.bounds)
      closeGuards.delete(id)
      const windows = get().windows.filter((w) => w.id !== id)
      set({ windows, focusedId: get().focusedId === id ? (topVisible(windows)?.id ?? null) : get().focusedId })
    },

    requestClose: async (id) => {
      const guard = closeGuards.get(id)
      if (guard && !(await guard())) return
      get().close(id)
    },

    focus: (id) => {
      const { windows, topZ, focusedId } = get()
      const win = windows.find((w) => w.id === id)
      if (!win) return
      if (focusedId === id && win.z === topZ && !win.minimized) return
      const z = topZ + 1
      set({ topZ: z, focusedId: id, windows: windows.map((w) => (w.id === id ? { ...w, z, minimized: false } : w)) })
    },

    minimize: (id) => {
      const windows = get().windows.map((w) => (w.id === id ? { ...w, minimized: true } : w))
      set({ windows, focusedId: get().focusedId === id ? (topVisible(windows)?.id ?? null) : get().focusedId })
    },

    restore: (id) => {
      patch(id, { minimized: false })
      get().focus(id)
    },

    toggleMaximize: (id) => patch(id, (w) => ({ mode: w.mode === 'maximized' ? 'normal' : 'maximized' })),

    setMode: (id, mode) => patch(id, { mode, minimized: false }),

    setBounds: (id, bounds) => {
      const win = get().windows.find((w) => w.id === id)
      const app = win && getApp(win.appId)
      if (!app) return
      patch(id, { bounds: clampBounds(bounds, app.minSize, get().area), mode: 'normal' })
    },

    setTitle: (id, title) => patch(id, { title }),

    updateParams: (id, params, replace = false) =>
      patch(id, (w) => ({ params: replace ? params : { ...w.params, ...params } })),

    activateFromTaskbar: (appId) => {
      const { windows, focusedId } = get()
      const appWindows = windows.filter((w) => w.appId === appId).sort((a, b) => b.z - a.z)
      if (appWindows.length === 0) {
        get().launch(appId)
        return
      }
      const focused = appWindows.find((w) => w.id === focusedId)
      if (focused && appWindows.length === 1) {
        get().minimize(focused.id)
        return
      }
      // With several windows, clicking cycles through them.
      const next = focused ? appWindows[appWindows.length - 1] : appWindows[0]
      get().focus(next.id)
    },

    minimizeAll: () => {
      const { windows } = get()
      const allMinimized = windows.every((w) => w.minimized)
      if (allMinimized) {
        // "Show desktop" toggles back.
        set({ windows: windows.map((w) => ({ ...w, minimized: false })) })
        const top = topVisible(get().windows)
        if (top) get().focus(top.id)
      } else {
        set({ windows: windows.map((w) => ({ ...w, minimized: true })), focusedId: null })
      }
    },

    cycle: () => {
      const ordered = [...get().windows].sort((a, b) => a.z - b.z)
      if (ordered.length > 0) get().focus(ordered[0].id)
    },

    closeAll: () => {
      for (const w of get().windows) kvSet(BOUNDS_KEY(w.appId), w.bounds)
      closeGuards.clear()
      set({ windows: [], focusedId: null })
    },

    setArea: (area) => {
      set((s) => ({
        area,
        windows: s.windows.map((w) => ({
          ...w,
          bounds: clampBounds(w.bounds, getApp(w.appId)?.minSize ?? { width: 200, height: 120 }, area),
        })),
      }))
    },

    restoreSession: () => {
      const saved = kvGet<PersistedWindow[]>(SESSION_KEY, [])
      const area = get().area
      let z = 1
      const windows: WindowState[] = saved
        .filter((w) => {
          // An app this account can no longer use (e.g. after losing superuser) isn't brought back.
          const app = getApp(w.appId)
          return app !== undefined && isAppAvailable(app)
        })
        .map((w) => {
          const destination = resolveAppLaunch(w.appId, w.params)
          const app = getApp(destination.appId)!
          return {
            ...w,
            ...destination,
            title: app.name,
            id: uid(),
            z: ++z,
            bounds: clampBounds(w.bounds, app.minSize, area),
          }
        })
        .filter((w) => isAppAvailable(getApp(w.appId)!))
      set({ windows, topZ: z, focusedId: topVisible(windows)?.id ?? null })
    },
  }
})

/** Persists the open-window session (debounced through the kv store). */
export function startSessionPersistence(): () => void {
  return useWindows.subscribe((state, prev) => {
    if (state.windows === prev.windows) return
    const ordered = [...state.windows].sort((a, b) => a.z - b.z)
    const session: PersistedWindow[] = ordered.map(({ appId, bounds, mode, minimized, params, title }) => ({
      appId,
      bounds,
      mode,
      minimized,
      params,
      title,
    }))
    kvSet(SESSION_KEY, session, 500)
  })
}
