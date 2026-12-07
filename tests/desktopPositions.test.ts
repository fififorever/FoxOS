import assert from 'node:assert/strict'
import test from 'node:test'
import { resolvePoint } from '../src/os/desktop/positions'
import { clampToGrid, fits } from '../src/os/widgets/grid'

test('icons preserve relative positions and edges across screen sizes', () => {
  const space = { width: 1000, height: 600 }
  assert.deepEqual(resolvePoint({ x: 500, y: 300, space }, { width: 2000, height: 900 }), { x: 1000, y: 450 })
  assert.deepEqual(resolvePoint({ x: 1000, y: 600, space }, { width: 400, height: 200 }), { x: 400, y: 200 })
  assert.deepEqual(resolvePoint({ x: 0, y: 0, space }, { width: 2000, height: 900 }), { x: 0, y: 0 })
})

test('legacy icons are clamped and zero travel never produces invalid positions', () => {
  assert.deepEqual(resolvePoint({ x: 900, y: 700 }, { width: 400, height: 200 }), { x: 400, y: 200 })
  assert.deepEqual(resolvePoint({ x: 0, y: 0, space: { width: 0, height: 0 } }, { width: 400, height: 200 }), {
    x: 0,
    y: 0,
  })
})

test('widgets preserve relative positions and sizes on a larger grid', () => {
  const layoutGrid = { cols: 12, rows: 8 }
  assert.deepEqual(clampToGrid({ x: 5, y: 3, w: 2, h: 2, layoutGrid }, { cols: 22, rows: 12 }), {
    x: 10,
    y: 5,
    w: 2,
    h: 2,
  })
  assert.deepEqual(clampToGrid({ x: 10, y: 6, w: 2, h: 2, layoutGrid }, { cols: 22, rows: 12 }), {
    x: 20,
    y: 10,
    w: 2,
    h: 2,
  })
})

test('shrinking then expanding restores saved widget geometry without drift', () => {
  const saved = { x: 10, y: 6, w: 2, h: 2, layoutGrid: { cols: 12, rows: 8 } }
  assert.deepEqual(clampToGrid(saved, { cols: 1, rows: 1 }), { x: 0, y: 0, w: 1, h: 1 })
  assert.deepEqual(clampToGrid(saved, saved.layoutGrid), { x: 10, y: 6, w: 2, h: 2 })
})

test('placement collision checks use the displayed widget positions', () => {
  const grid = { cols: 22, rows: 12 }
  const other = clampToGrid({ x: 10, y: 6, w: 2, h: 2, layoutGrid: { cols: 12, rows: 8 } }, grid)
  assert.equal(fits({ x: 20, y: 10, w: 1, h: 1 }, [other], grid), false)
  assert.equal(fits({ x: 10, y: 6, w: 1, h: 1 }, [other], grid), true)
})
