// Provider PNG exports, ported from MedReminder's web/lib/export (canvas.ts + wellbeing.ts).
// Drawn to an offscreen canvas so the output is a clean, theme-neutral white document.

import type { CheckIn } from '@shared/care/models'
import {
  dayState,
  lastDays,
  MAX_SCORE,
  MOOD_WORDS,
  NEGLECT_SCORE,
  plottedScore,
  prettyDay,
  rangeStats,
  type DayState,
} from './wellbeing'

import {
  PALETTE,
  MOOD_COLORS,
  NEGLECT_COLOR,
  type ExportProfile,
  measureWidth,
  roundRect,
  type Doc,
  renderDoc,
  resolveAccent,
  drawHeader,
  drawFooter,
  sectionLabel,
  DISCLAIMER,
} from '@/lib/exportCanvas'

// ---- Wellbeing document ----

const WINDOW_DAYS = 30

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, n) => sum + n, 0) / values.length
}

function fmt(value: number | null, digits = 1): string {
  return value === null ? '-' : value.toFixed(digits)
}

// --- Stat tiles -------------------------------------------------------------

interface Tile {
  label: string
  value: string
  sub: string
}

function buildTiles(checkIns: CheckIn[], states: DayState[]): Tile[] {
  const stats = rangeStats(states)
  const sleep = checkIns.map((c) => c.sleep).filter((n): n is number => n !== null)
  const energy = checkIns.map((c) => c.energy).filter((n): n is number => n !== null)
  const anxiety = checkIns.map((c) => c.anxiety).filter((n): n is number => n !== null)
  const lowDays = states.filter((s) => s.kind === 'logged' && s.level <= 2).length
  return [
    { label: 'Check-ins', value: `${stats.logged}`, sub: `of ${WINDOW_DAYS} days` },
    {
      label: 'Missed',
      value: `${stats.missed}`,
      sub: stats.missed === 1 ? 'prompt unanswered' : 'prompts unanswered',
    },
    { label: 'Low days', value: `${lowDays}`, sub: 'rated awful or low' },
    { label: 'Avg wellbeing', value: fmt(stats.average), sub: 'of 5, logged days' },
    { label: 'Avg mood', value: fmt(mean(checkIns.map((c) => c.mood))), sub: 'of 5, logged days' },
    { label: 'Avg sleep', value: fmt(mean(sleep)), sub: sleep.length ? `${sleep.length} logged` : 'not logged' },
    { label: 'Avg energy', value: fmt(mean(energy)), sub: energy.length ? `${energy.length} logged` : 'not logged' },
    {
      label: 'Avg anxiety',
      value: fmt(mean(anxiety)),
      sub: anxiety.length ? 'lower is calmer' : 'not logged',
    },
  ]
}

function drawTiles(doc: Doc, tiles: Tile[]): void {
  const cols = 4
  const rows = Math.ceil(tiles.length / cols)
  const gap = 12
  const tileW = (doc.width - gap * (cols - 1)) / cols
  const tileH = 66

  for (let i = 0; i < tiles.length; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = doc.left + col * (tileW + gap)
    const y = doc.y + row * (tileH + gap)
    if (doc.paint) {
      roundRect(doc.ctx, x, y, tileW, tileH, 12)
      doc.ctx.fillStyle = PALETTE.panel
      doc.ctx.fill()
      doc.ctx.strokeStyle = PALETTE.panelEdge
      doc.ctx.lineWidth = 1
      doc.ctx.stroke()
    }
    doc.drawText(tiles[i].label.toUpperCase(), x + 14, y + 12, {
      size: 9.5,
      weight: 700,
      color: PALETTE.faint,
    })
    doc.drawText(tiles[i].value, x + 14, y + 26, { size: 22, weight: 700, color: PALETTE.ink })
    doc.drawText(tiles[i].sub, x + 14, y + 48, { size: 10.5, weight: 500, color: PALETTE.muted })
  }

  doc.y += rows * tileH + (rows - 1) * gap
}

// --- Composite line chart ---------------------------------------------------

function drawChart(doc: Doc, days: string[], states: DayState[]): void {
  const accent = resolveAccent()
  const axisGutter = 58 // left space for the y-axis word labels
  const topPad = 6
  const plotH = 208
  const labelH = 20
  const plotLeft = doc.left + axisGutter
  const plotRight = doc.right
  const plotWidth = plotRight - plotLeft
  const plotTop = doc.y + topPad
  const plotBottom = plotTop + plotH

  // Scale runs 0..MAX_SCORE: 0 is the "missed" floor beneath level 1.
  const yForScore = (score: number) => plotBottom - (score / MAX_SCORE) * plotH
  const xForIndex = (index: number) =>
    days.length > 1 ? plotLeft + (index / (days.length - 1)) * plotWidth : plotLeft + plotWidth / 2

  if (doc.paint) {
    const ctx = doc.ctx
    // Horizontal gridlines + y labels, level 0 ("missed") through 5.
    for (let level = 0; level <= 5; level++) {
      const y = yForScore(level)
      ctx.strokeStyle = level === 3 ? '#d1d5db' : PALETTE.hairline
      ctx.lineWidth = 1
      ctx.beginPath()
      if (level === 3) ctx.setLineDash([3, 4])
      ctx.moveTo(plotLeft, Math.round(y) + 0.5)
      ctx.lineTo(plotRight, Math.round(y) + 0.5)
      ctx.stroke()
      ctx.setLineDash([])
      doc.drawText(level === 0 ? 'missed' : MOOD_WORDS[level], doc.left, y - 8, {
        size: 11,
        weight: 600,
        color: level === 0 ? PALETTE.faint : PALETTE.muted,
      })
      doc.drawText(level === 0 ? '-' : String(level), plotLeft - 20, y - 7, {
        size: 9.5,
        weight: 500,
        align: 'right',
        color: PALETTE.faint,
      })
    }

    // X-axis date ticks at a handful of evenly spaced days.
    const tickIndexes = [0, 7, 14, 21, 29].filter((i) => i < days.length)
    for (const i of tickIndexes) {
      doc.drawText(prettyDay(days[i]), xForIndex(i), plotBottom + 6, {
        size: 10,
        weight: 500,
        align: i === 0 ? 'left' : i >= days.length - 1 ? 'right' : 'center',
        color: PALETTE.faint,
      })
    }

    // Trend line + dots over every day that has something to say — logged
    // days at their composite, missed days at the 0 floor. The line drops
    // into a gap rather than gliding over it.
    const points = days
      .map((_day, index) => ({ index, state: states[index] }))
      .filter((p) => p.state.kind !== 'none')
      .map((p) => ({
        x: xForIndex(p.index),
        y: yForScore(plottedScore(p.state) ?? NEGLECT_SCORE),
        color: p.state.kind === 'logged' ? MOOD_COLORS[p.state.level] : NEGLECT_COLOR,
      }))

    if (points.length === 0) {
      const msg = 'No check-ins or reminders in the last 30 days.'
      const midY = plotTop + plotH / 2
      const w = measureWidth(msg, { size: 13, weight: 500 })
      // Clear a pill behind the text so the dashed midline doesn't strike through it.
      roundRect(ctx, plotLeft + plotWidth / 2 - w / 2 - 14, midY - 15, w + 28, 30, 8)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      doc.drawText(msg, plotLeft + plotWidth / 2, midY - 8, {
        size: 13,
        weight: 500,
        align: 'center',
        color: PALETTE.faint,
      })
    } else {
      if (points.length > 1) {
        ctx.strokeStyle = accent
        ctx.lineWidth = 2.5
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.beginPath()
        points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
        ctx.stroke()
      }
      for (const p of points) {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2)
        ctx.fillStyle = p.color
        ctx.fill()
        ctx.lineWidth = 1.5
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
      }
    }
  }

  doc.y = plotBottom + labelH
}

// --- Daily level strip ------------------------------------------------------

function drawStrip(doc: Doc, days: string[], states: DayState[]): void {
  const gap = 3
  const cellW = (doc.width - gap * (days.length - 1)) / days.length
  const cellH = 22
  if (doc.paint) {
    days.forEach((_day, i) => {
      const state = states[i]
      const x = doc.left + i * (cellW + gap)
      roundRect(doc.ctx, x, doc.y, cellW, cellH, 3)
      doc.ctx.fillStyle =
        state.kind === 'logged' ? MOOD_COLORS[state.level] : state.kind === 'neglect' ? NEGLECT_COLOR : MOOD_COLORS[0]
      doc.ctx.fill()
    })
  }
  doc.y += cellH + 8

  // Legend: Low → High swatches.
  if (doc.paint) {
    const ctx = doc.ctx
    doc.drawText('Low', doc.left, doc.y + 1, { size: 10.5, weight: 500, color: PALETTE.faint })
    let sx = doc.left + 30
    for (let level = 1; level <= 5; level++) {
      roundRect(ctx, sx, doc.y - 1, 12, 12, 3)
      ctx.fillStyle = MOOD_COLORS[level]
      ctx.fill()
      sx += 16
    }
    doc.drawText('High', sx + 2, doc.y + 1, { size: 10.5, weight: 500, color: PALETTE.faint })
    // Missed sits apart from the Low→High ramp: it is not a rating.
    sx += 40
    roundRect(ctx, sx, doc.y - 1, 12, 12, 3)
    ctx.fillStyle = NEGLECT_COLOR
    ctx.fill()
    doc.drawText('Missed check-in', sx + 18, doc.y + 1, {
      size: 10.5,
      weight: 500,
      color: PALETTE.faint,
    })
  }
  doc.y += 16
}

// --- Document ---------------------------------------------------------------

export function buildWellbeingPng(
  recent: CheckIn[],
  neglectedDays: string[],
  profile: ExportProfile,
): HTMLCanvasElement {
  const generatedAt = new Date()
  const days = lastDays(WINDOW_DAYS, profile.timezone)
  const windowKeys = new Set(days)
  const inWindow = recent.filter((c) => windowKeys.has(c.day))
  const byDay = new Map(inWindow.map((c) => [c.day, c]))
  const neglected = new Set(neglectedDays)
  const states = days.map((day) => dayState(day, byDay, neglected))
  const tiles = buildTiles(inWindow, states)

  return renderDoc((doc) => {
    drawHeader(doc, {
      title: 'Wellbeing Summary',
      subtitle: profile.name ? `For ${profile.name} · Last 30 days` : 'Last 30 days',
      profile,
      generatedAt,
    })

    drawTiles(doc, tiles)
    doc.gap(24)

    sectionLabel(doc, 'Wellbeing trend')
    drawChart(doc, days, states)
    doc.gap(18)

    sectionLabel(doc, 'Daily wellbeing')
    drawStrip(doc, days, states)
    doc.gap(10)

    doc.paragraph(
      'Wellbeing is a 1 to 5 composite of mood, sleep, energy, and anxiety (inverted, so calmer days score higher). ' +
        'Only ratings that were logged contribute. A day marked “missed” is one where a check-in reminder was ' +
        'delivered and no check-in was recorded; it is plotted at the floor of the chart but is excluded from ' +
        'every average above, so the averages describe reported wellbeing only. Days with no reminder and no ' +
        'check-in are left blank.',
      { size: 11, color: PALETTE.muted, lineHeight: 16 },
    )

    drawFooter(doc, DISCLAIMER)
  })
}
