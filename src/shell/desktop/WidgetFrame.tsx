import { Component, Suspense, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Copy, GripHorizontal, LayoutDashboard, Loader2, Pencil, Trash2, TriangleAlert } from 'lucide-react'
import type { WidgetRecord } from '@shared/widgets'
import { cn } from '@/lib/format'
import { launchApp } from '@/os/launch'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { CELL, cellToPx, fits, pxToCell, pxToSpan, type Rect } from '@/os/widgets/grid'
import { duplicateWidget, placeWidget, useWidgetEditor, widgetStore } from '@/os/widgets/store'
import type { AnyWidgetDefinition } from '@/widgets/types'

/** Keeps one broken widget from taking down the desktop. */
class WidgetErrorBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-1 p-3 text-center"
        title={this.state.error.message}
      >
        <TriangleAlert size={18} className="text-amber-400" />
        <div className="text-[0.78rem] text-muted">{this.props.name} stopped working</div>
        <button
          type="button"
          className="text-[0.74rem] text-accent hover:underline"
          onClick={() => this.setState({ error: null })}
        >
          Reload widget
        </button>
      </div>
    )
  }
}

type Interaction = {
  kind: 'move' | 'resize'
  px: { left: number; top: number; width: number; height: number }
  target: Rect
  valid: boolean
}

type Props = {
  widget: WidgetRecord
  def: AnyWidgetDefinition
  /** Where the widget is drawn, already clamped to the current grid. */
  rect: Rect
  grid: { cols: number; rows: number }
  others: Rect[]
}

export function WidgetFrame({ widget, def, rect, grid, others }: Props) {
  const editing = useWidgetEditor((s) => s.editing)
  const [interaction, setInteraction] = useState<Interaction | null>(null)
  const interactionRef = useRef<Interaction | null>(null)
  const set = (next: Interaction | null) => {
    interactionRef.current = next
    setInteraction(next)
  }

  const base = cellToPx(rect)
  const max = def.maxSize ?? { w: grid.cols, h: grid.rows }

  /** Pointer-capture drag, like windows: the card follows the pointer while a snapped outline shows where it will land. */
  const startInteraction = (kind: Interaction['kind']) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget as HTMLElement
    const startX = event.clientX
    const startY = event.clientY
    target.setPointerCapture(event.pointerId)

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      let px = base
      let next: Rect
      if (kind === 'move') {
        px = { ...base, left: base.left + dx, top: base.top + dy }
        next = { ...rect, x: pxToCell(px.left), y: pxToCell(px.top) }
      } else {
        const width = Math.max(CELL, base.width + dx)
        const height = Math.max(CELL, base.height + dy)
        px = { ...base, width, height }
        next = {
          ...rect,
          w: Math.min(max.w, Math.max(def.minSize.w, pxToSpan(width))),
          h: Math.min(max.h, Math.max(def.minSize.h, pxToSpan(height))),
        }
      }
      set({ kind, px, target: next, valid: fits(next, others, grid) })
    }
    const onUp = () => {
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
      const final = interactionRef.current
      // An invalid drop (overlap or off the desktop) just snaps back.
      if (final?.valid) placeWidget(widget.id, final.target)
      set(null)
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
  }

  const menu = contextMenuHandler(() => [
    {
      label: 'Widget settings...',
      icon: Pencil,
      action: () => launchApp('widgets', { section: 'desktop', id: widget.id }),
    },
    { label: 'Duplicate', icon: Copy, action: () => void duplicateWidget(widget.id) },
    { label: 'Remove', icon: Trash2, danger: true, action: () => widgetStore.remove(widget.id) },
    separator,
    {
      label: editing ? 'Done arranging' : 'Arrange widgets',
      icon: GripHorizontal,
      checked: editing,
      action: () => useWidgetEditor.getState().setEditing(!editing),
    },
    { label: 'Add widget...', icon: LayoutDashboard, action: () => launchApp('widgets', { section: 'gallery' }) },
  ])

  const px = interaction?.px ?? base
  const ghost = interaction ? cellToPx(interaction.target) : null
  const Widget = def.component
  const size = { w: rect.w, h: rect.h, width: base.width, height: base.height }

  return (
    <>
      {ghost && (
        <div
          className={cn(
            'pointer-events-none absolute z-20 rounded-2xl border-2 border-dashed',
            interaction!.valid ? 'border-accent bg-accent/10' : 'border-red-400 bg-red-400/10',
          )}
          style={ghost}
        />
      )}
      <div
        className={cn(
          'pointer-events-auto absolute',
          !def.frameless && 'glass overflow-hidden rounded-2xl bg-surface text-fg shadow-window ring-1 ring-line',
          editing && 'cursor-grab ring-2 ring-accent/60',
          interaction && 'z-10 cursor-grabbing opacity-90',
          !interaction && 'transition-[left,top,width,height] duration-150',
        )}
        style={px}
        onContextMenu={menu}
        onPointerDown={editing ? startInteraction('move') : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={cn('h-full w-full', editing && 'pointer-events-none select-none')}>
          <WidgetErrorBoundary name={def.name}>
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-faint">
                  <Loader2 size={18} className="animate-spin" />
                </div>
              }
            >
              <Widget
                id={widget.id}
                options={{ ...def.defaults, ...widget.options }}
                size={size}
                editing={editing}
                setOptions={(patch: object) =>
                  widgetStore.update(widget.id, (w) => ({ options: { ...w.options, ...patch } }))
                }
              />
            </Suspense>
          </WidgetErrorBoundary>
        </div>
        {editing && (def.minSize.w !== max.w || def.minSize.h !== max.h) && (
          <div
            className="absolute right-0 bottom-0 h-5 w-5 cursor-nwse-resize rounded-tl-lg rounded-br-2xl bg-accent/80"
            style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
            title="Resize"
            onPointerDown={startInteraction('resize')}
          />
        )}
      </div>
    </>
  )
}

/** Faint cell outlines shown behind the widgets while arranging. */
export function GridGuide({ grid }: { grid: { cols: number; rows: number } }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {Array.from({ length: grid.cols * grid.rows }, (_, i) => (
        <div
          key={i}
          className="absolute rounded-xl border border-white/10"
          style={{ ...cellToPx({ x: i % grid.cols, y: Math.floor(i / grid.cols), w: 1, h: 1 }) }}
        />
      ))}
    </div>
  )
}
