// Offscreen-canvas toolkit for the provider PNG exports.
//
// Layout runs in two passes over the same `layout` callback: pass 1 measures
// (paint=false) to learn the content height, pass 2 paints at that height.
// Text metrics come from a shared scratch context so wrapping is identical in
// both passes and unaffected by the paint context's hi-DPI transform.

export const FAMILY = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

export const EXPORT_SCALE = 2 // 2x for crisp text on the exported PNG
export const DOC_WIDTH = 720 // CSS px; PNG is DOC_WIDTH * EXPORT_SCALE wide
export const DOC_PAD = 40
export const CONTENT_WIDTH = DOC_WIDTH - DOC_PAD * 2

// The default palette for print-friendly exports.
export const PALETTE = {
  paper: '#ffffff',
  ink: '#18181b',
  muted: '#52525b',
  faint: '#9ca3af',
  hairline: '#e5e7eb',
  panel: '#f8fafc',
  panelEdge: '#eef2f7',
} as const

const PALETTES = {
  light: PALETTE,
  dark: {
    paper: '#15171e',
    ink: '#e9eaf0',
    muted: '#a0a4b3',
    faint: '#969bae',
    hairline: '#3a3d4a',
    panel: '#1e212a',
    panelEdge: '#30323b',
  },
} as const

type ExportTheme = keyof typeof PALETTES

// Wellbeing level 0..5 → color / word. Mirrors components/MoodTrend.tsx
// (solid semantic tones red→amber→emerald), index 0 = no check-in.
export const MOOD_COLORS = ['#e5e7eb', '#ef4444', '#f59e0b', '#fcd34d', '#34d399', '#059669']
/** A prompted-but-unanswered day. Deliberately colourless — it reports an
 *  absence of data, not a bad day, and must not read as a level-1 rating. */
export const NEGLECT_COLOR = '#94a3b8'

export interface ExportProfile {
  name: string
  timezone: string
}

/** YYYY-MM-DD in local time — for export filenames. */
export function stampKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// --- Font + measurement -----------------------------------------------------

export interface FontSpec {
  size: number
  weight?: number
  italic?: boolean
}

export function fontString({ size, weight = 400, italic = false }: FontSpec): string {
  return `${italic ? 'italic ' : ''}${weight} ${size}px ${FAMILY}`
}

let scratch: CanvasRenderingContext2D | null = null
function scratchCtx(): CanvasRenderingContext2D {
  if (!scratch) {
    const c = document.createElement('canvas')
    scratch = c.getContext('2d')
    if (!scratch) throw new Error('Canvas 2D unavailable')
  }
  return scratch
}

export function measureWidth(text: string, spec: FontSpec): number {
  const ctx = scratchCtx()
  ctx.font = fontString(spec)
  return ctx.measureText(text).width
}

/** Greedy word wrap; hard-breaks any single word wider than maxWidth. */
export function measureLines(text: string, spec: FontSpec, maxWidth: number): string[] {
  const ctx = scratchCtx()
  ctx.font = fontString(spec)
  const limit = Math.max(24, maxWidth)
  const lines: string[] = []
  let cur = ''

  const pushBrokenWord = (word: string) => {
    let chunk = ''
    for (const ch of word) {
      if (chunk && ctx.measureText(chunk + ch).width > limit) {
        lines.push(chunk)
        chunk = ch
      } else {
        chunk += ch
      }
    }
    return chunk
  }

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const trial = cur ? `${cur} ${word}` : word
    if (ctx.measureText(trial).width <= limit) {
      cur = trial
      continue
    }
    if (cur) lines.push(cur)
    // The lone word may still overflow — break it across lines.
    cur = ctx.measureText(word).width > limit ? pushBrokenWord(word) : word
  }
  if (cur) lines.push(cur)
  return lines.length ? lines : ['']
}

// --- Drawing primitives -----------------------------------------------------

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export interface TextStyle extends FontSpec {
  color?: string
  align?: CanvasTextAlign
}

/** A top-down layout cursor over a content column. Paint methods no-op when
 *  `paint` is false but still advance `y`, so measure and paint stay in lockstep. */
export class Doc {
  y = DOC_PAD

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly paint: boolean,
    readonly left = DOC_PAD,
    readonly width = CONTENT_WIDTH,
    readonly theme: ExportTheme = 'light',
  ) {}

  get palette() {
    return PALETTES[this.theme]
  }

  get right(): number {
    return this.left + this.width
  }

  gap(px: number): void {
    this.y += px
  }

  /** Paint text without moving the cursor. `yTop` is the top of the text box. */
  drawText(text: string, x: number, yTop: number, style: TextStyle): void {
    if (!this.paint) return
    const { size, weight, italic, color = this.palette.ink, align = 'left' } = style
    this.ctx.font = fontString({ size, weight, italic })
    this.ctx.fillStyle = color
    this.ctx.textAlign = align
    this.ctx.textBaseline = 'alphabetic'
    this.ctx.fillText(text, x, yTop + size)
  }

  /** One line at the cursor; advances by lineHeight (default 1.4×). */
  line(text: string, style: TextStyle & { x?: number; lineHeight?: number }): void {
    const { x = this.left, lineHeight = style.size * 1.4 } = style
    this.drawText(text, style.align === 'right' ? this.right : x, this.y, style)
    this.y += lineHeight
  }

  /** Wrapped paragraph within [x, x+maxWidth]; advances past every line. */
  paragraph(text: string, style: TextStyle & { x?: number; maxWidth?: number; lineHeight?: number }): number {
    const x = style.x ?? this.left
    const maxWidth = style.maxWidth ?? this.right - x
    const lineHeight = style.lineHeight ?? style.size * 1.45
    const lines = measureLines(text, style, maxWidth)
    for (const ln of lines) {
      this.drawText(ln, x, this.y, style)
      this.y += lineHeight
    }
    return lines.length
  }

  /** Horizontal hairline at the cursor; advances 1px. */
  rule(color: string = this.palette.hairline, inset = 0): void {
    if (this.paint) {
      this.ctx.strokeStyle = color
      this.ctx.lineWidth = 1
      this.ctx.beginPath()
      this.ctx.moveTo(this.left + inset, Math.round(this.y) + 0.5)
      this.ctx.lineTo(this.right - inset, Math.round(this.y) + 0.5)
      this.ctx.stroke()
    }
    this.y += 1
  }
}

// --- Document orchestration -------------------------------------------------

/** Run `layout` once to measure, once to paint, and return the finished canvas. */
export function renderDoc(layout: (doc: Doc) => void, theme: ExportTheme = 'light'): HTMLCanvasElement {
  const measurer = new Doc(scratchCtx(), false, DOC_PAD, CONTENT_WIDTH, theme)
  layout(measurer)
  const height = Math.ceil(measurer.y + DOC_PAD)

  const canvas = document.createElement('canvas')
  canvas.width = DOC_WIDTH * EXPORT_SCALE
  canvas.height = height * EXPORT_SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D unavailable')
  const doc = new Doc(ctx, true, DOC_PAD, CONTENT_WIDTH, theme)
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE)
  ctx.fillStyle = doc.palette.paper
  ctx.fillRect(0, 0, DOC_WIDTH, height)

  layout(doc)
  return canvas
}

/** Trigger a browser download of the canvas as a PNG. */
export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode PNG'))
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      resolve()
    }, 'image/png')
  })
}

// Ported from MedReminder's web/lib/export/canvas.ts.

// --- Accent + shared chrome -------------------------------------------------

/** The user's live accent (brand-600) as an rgb() string, pink as fallback. */
export function resolveAccent(fallback = 'rgb(238, 95, 167)'): string {
  if (typeof window === 'undefined') return fallback
  // FoxOS exposes the accent as a CSS color on --fx-accent.
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--fx-accent').trim()
  return raw || fallback
}

function drawPillMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, accent: string): void {
  roundRect(ctx, x, y, size, size, size * 0.28)
  ctx.fillStyle = accent
  ctx.fill()
  // White "+" — deterministic across platforms (unlike an emoji glyph).
  const cx = x + size / 2
  const cy = y + size / 2
  const arm = size * 0.5
  const thick = size * 0.16
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, cx - thick / 2, cy - arm / 2, thick, arm, thick / 2)
  ctx.fill()
  roundRect(ctx, cx - arm / 2, cy - thick / 2, arm, thick, thick / 2)
  ctx.fill()
}

function formatStamp(date: Date, timezone: string): string {
  try {
    return date.toLocaleString(undefined, {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: timezone || undefined,
    })
  } catch {
    return date.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })
  }
}

export function drawHeader(
  doc: Doc,
  opts: { title: string; subtitle: string; profile: ExportProfile; generatedAt: Date },
): void {
  const accent = resolveAccent()
  if (doc.paint) {
    doc.ctx.fillStyle = accent
    doc.ctx.fillRect(0, 0, DOC_WIDTH, 6)
  }

  const mark = 36
  const markX = doc.left
  const markY = doc.y
  if (doc.paint) drawPillMark(doc.ctx, markX, markY, mark, accent)

  const textX = markX + mark + 14
  doc.drawText(opts.title, textX, markY - 1, { size: 21, weight: 700 })
  doc.drawText(opts.subtitle, textX, markY + 20, { size: 13, weight: 500, color: doc.palette.muted })

  doc.y = markY + mark + 14
  const tz = opts.profile.timezone ? ` · ${opts.profile.timezone}` : ''
  doc.line(`Generated ${formatStamp(opts.generatedAt, opts.profile.timezone)}${tz}`, {
    size: 11.5,
    color: doc.palette.faint,
  })
  doc.gap(8)
  doc.rule()
  doc.gap(18)
}

export function drawFooter(doc: Doc, note: string): void {
  doc.gap(20)
  doc.rule()
  doc.gap(11)
  doc.paragraph(note, { size: 10.5, color: doc.palette.faint, lineHeight: 15 })
}

/** Section label with an optional count and a divider below it. */
export function sectionLabel(doc: Doc, title: string, count?: number): void {
  doc.drawText(title.toUpperCase(), doc.left, doc.y, {
    size: 12,
    weight: 700,
    color: doc.theme === 'dark' ? doc.palette.ink : resolveAccent(),
  })
  if (count !== undefined) {
    doc.drawText(String(count), doc.right, doc.y + 0.5, {
      size: 11.5,
      weight: 600,
      color: doc.palette.faint,
      align: 'right',
    })
  }
  doc.y += 18
  doc.rule()
  doc.gap(12)
}

export const DISCLAIMER =
  'Generated by FoxOS for personal record-keeping. This is a self-reported summary, ' +
  'not a medical record, and is not a substitute for professional medical advice.'
