import type { Size } from '@/os/apps/types'

/** Desktop widgets snap to a grid of square cells. Geometry is stored in cells, never pixels. */
export const CELL = 88
export const GAP = 12
export const PAD = 16

export type Rect = { x: number; y: number; w: number; h: number }

export const gridSize = (area: Size) => ({
  cols: Math.max(1, Math.floor((area.width - PAD * 2 + GAP) / (CELL + GAP))),
  rows: Math.max(1, Math.floor((area.height - PAD * 2 + GAP) / (CELL + GAP))),
})

export const spanPx = (cells: number) => cells * CELL + (cells - 1) * GAP

export const cellToPx = (rect: Rect) => ({
  left: PAD + rect.x * (CELL + GAP),
  top: PAD + rect.y * (CELL + GAP),
  width: spanPx(rect.w),
  height: spanPx(rect.h),
})

/** Nearest cell to a pixel offset from the grid origin. */
export const pxToCell = (px: number) => Math.round((px - PAD) / (CELL + GAP))

/** Cells needed to cover a pixel length. */
export const pxToSpan = (px: number) => Math.max(1, Math.round((px + GAP) / (CELL + GAP)))

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function fits(rect: Rect, others: Rect[], grid: { cols: number; rows: number }) {
  return (
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x + rect.w <= grid.cols &&
    rect.y + rect.h <= grid.rows &&
    !others.some((o) => overlaps(rect, o))
  )
}

/**
 * First free spot for a widget of this size, scanning columns from the right edge so new widgets
 * stay clear of the desktop icons, which fill in from the left.
 */
export function findFreeSpot(
  size: { w: number; h: number },
  others: Rect[],
  grid: { cols: number; rows: number },
): Rect | null {
  for (let x = grid.cols - size.w; x >= 0; x--) {
    for (let y = 0; y + size.h <= grid.rows; y++) {
      const rect = { x, y, ...size }
      if (fits(rect, others, grid)) return rect
    }
  }
  return null
}

/** Keeps a widget on screen when the browser is smaller than when it was placed. Render-time only. */
export function clampToGrid(
  rect: Rect & { layoutGrid?: { cols: number; rows: number } },
  grid: { cols: number; rows: number },
): Rect {
  const w = Math.min(rect.w, grid.cols)
  const h = Math.min(rect.h, grid.rows)
  const source = rect.layoutGrid
  const x = source && source.cols > rect.w ? Math.round((rect.x / (source.cols - rect.w)) * (grid.cols - w)) : rect.x
  const y = source && source.rows > rect.h ? Math.round((rect.y / (source.rows - rect.h)) * (grid.rows - h)) : rect.y
  return { w, h, x: Math.max(0, Math.min(x, grid.cols - w)), y: Math.max(0, Math.min(y, grid.rows - h)) }
}
