import { create } from 'zustand'
import type { WidgetRecord } from '@shared/widgets'
import { kvGet, kvSet } from '@/os/kv'
import { notify } from '@/os/notifications/store'
import { createRecordStore } from '@/os/personal/recordStore'
import { useWindows } from '@/os/windows/store'
import { getWidget } from '@/widgets/registry'
import { clampToGrid, findFreeSpot, fits, gridSize, type Rect } from './grid'

export const widgetStore = createRecordStore<WidgetRecord>('widgets', () => ({
  kind: 'clock',
  options: {},
  x: 0,
  y: 0,
  w: 2,
  h: 2,
}))

/** Desktop edit mode: widgets show handles and can be dragged and resized. */
export const useWidgetEditor = create<{ editing: boolean; setEditing: (editing: boolean) => void }>((set) => ({
  editing: false,
  setEditing: (editing) => set({ editing }),
}))

const currentGrid = () => gridSize(useWindows.getState().area)
const othersThan = (id: string | null): Rect[] =>
  widgetStore
    .getState()
    .items.filter((w) => w.id !== id)
    .map((w) => clampToGrid(w, currentGrid()))

/** Places a new widget in the first free spot. Returns null (and says so) when the desktop is full. */
export function addWidget(kind: string): WidgetRecord | null {
  const def = getWidget(kind)
  if (!def) return null
  const spot =
    findFreeSpot(def.defaultSize, othersThan(null), currentGrid()) ??
    findFreeSpot(def.minSize, othersThan(null), currentGrid())
  if (!spot) {
    notify({
      title: 'No room on the desktop',
      message: `Remove or shrink a widget to make space for ${def.name}.`,
      tone: 'error',
    })
    return null
  }
  return widgetStore.create({ kind, options: { ...def.defaults }, ...spot, layoutGrid: currentGrid() })
}

export function duplicateWidget(id: string): WidgetRecord | null {
  const source = widgetStore.get(id)
  if (!source) return null
  const spot = findFreeSpot({ w: source.w, h: source.h }, othersThan(null), currentGrid())
  if (!spot) {
    notify({
      title: 'No room on the desktop',
      message: 'There is no free space for a copy of this widget.',
      tone: 'error',
    })
    return null
  }
  return widgetStore.create({
    kind: source.kind,
    options: structuredClone(source.options),
    ...spot,
    layoutGrid: currentGrid(),
  })
}

/** Moves or resizes a widget. Returns false when the target overlaps another widget or leaves the desktop. */
export function placeWidget(id: string, rect: Rect): boolean {
  if (!fits(rect, othersThan(id), currentGrid())) return false
  widgetStore.update(id, { ...rect, layoutGrid: currentGrid() })
  return true
}

/** Resizes in place when possible, otherwise moves the widget to the first spot where the new size fits. */
export function resizeWidget(id: string, size: { w: number; h: number }): boolean {
  const widget = widgetStore.get(id)
  if (!widget) return false
  const displayed = clampToGrid(widget, currentGrid())
  if (placeWidget(id, { x: displayed.x, y: displayed.y, ...size })) return true
  const spot = findFreeSpot(size, othersThan(id), currentGrid())
  if (!spot) return false
  widgetStore.update(id, { ...spot, layoutGrid: currentGrid() })
  return true
}

const SEEDED_KEY = 'widgets.seeded'

/**
 * The Fox companion used to be a fixed overlay behind a "Show Fox on the desktop" setting.
 * The first time widgets load, it becomes a regular widget unless the user had hidden it.
 */
export async function seedWidgets(): Promise<void> {
  await widgetStore.load()
  if (kvGet(SEEDED_KEY, false)) return
  kvSet(SEEDED_KEY, true)
  const hidden = kvGet<{ companionWidget?: boolean }>('settings', {}).companionWidget === false
  if (hidden || widgetStore.getState().items.length > 0) return
  const grid = currentGrid()
  const spot: Rect = { x: grid.cols - 1, y: 0, w: 1, h: 1 }
  if (fits(spot, othersThan(null), grid)) widgetStore.create({ kind: 'fox', options: {}, ...spot, layoutGrid: grid })
}
