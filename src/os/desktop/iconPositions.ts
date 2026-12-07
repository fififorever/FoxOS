import { create } from 'zustand'
import { kvGet, kvSet } from '../kv'
import { canonicalAppId } from '@shared/apps'
import type { SavedPoint, PositionSpace } from './positions'
export type { Point } from './positions'

const POSITIONS_KEY = 'desktop.iconPositions'

/** Saved desktop icon positions, keyed by desktop item key. Unsaved icons are auto-arranged. */
export const useIconPositions = create<{
  positions: Record<string, SavedPoint>
  set: (key: string, point: SavedPoint) => void
  migrate: (space: PositionSpace) => void
  reset: () => void
  load: () => void
}>((set, get) => ({
  positions: {},
  migrate: (space) => {
    const old = get().positions
    if (!Object.values(old).some((p) => !p.space)) return
    const positions = Object.fromEntries(Object.entries(old).map(([key, p]) => [key, p.space ? p : { ...p, space }]))
    set({ positions })
    kvSet(POSITIONS_KEY, positions)
  },
  set: (key, point) => {
    const positions = { ...get().positions, [key]: point }
    set({ positions })
    kvSet(POSITIONS_KEY, positions)
  },
  reset: () => {
    set({ positions: {} })
    kvSet(POSITIONS_KEY, {})
  },
  load: () => {
    const saved = kvGet<Record<string, SavedPoint>>(POSITIONS_KEY, {})
    const positions = { ...saved }
    for (const [key, point] of Object.entries(saved)) {
      if (!key.startsWith('app:')) continue
      const canonical = `app:${canonicalAppId(key.slice(4))}`
      positions[canonical] ??= point
    }
    set({ positions })
  },
}))
