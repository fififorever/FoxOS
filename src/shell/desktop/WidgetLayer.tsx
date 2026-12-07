import { useEffect } from 'react'
import { Check } from 'lucide-react'
import { useAccount } from '@/os/auth'
import { useRecords } from '@/os/personal/recordStore'
import { useWindows } from '@/os/windows/store'
import { clampToGrid, gridSize } from '@/os/widgets/grid'
import { seedWidgets, useWidgetEditor, widgetStore } from '@/os/widgets/store'
import { getWidget } from '@/widgets/registry'
import { GridGuide, WidgetFrame } from './WidgetFrame'

/** Desktop widgets, drawn above the wallpaper and icons and below every window. */
export function WidgetLayer() {
  useAccount((s) => s.user)
  const widgets = useRecords(widgetStore)
  const area = useWindows((s) => s.area)
  const editing = useWidgetEditor((s) => s.editing)
  const grid = gridSize(area)

  useEffect(() => void seedWidgets(), [])

  useEffect(() => {
    for (const widget of widgets) {
      if (!widget.layoutGrid) widgetStore.update(widget.id, { layoutGrid: grid })
    }
  }, [widgets, grid.cols, grid.rows])

  useEffect(() => {
    let refreshing = false
    const refresh = async () => {
      if (document.hidden || useWidgetEditor.getState().editing || refreshing) return
      refreshing = true
      try {
        await widgetStore.refresh()
      } catch (error) {
        console.error('Could not refresh desktop widgets', error)
      } finally {
        refreshing = false
      }
    }
    const timer = setInterval(() => void refresh(), 15_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  // Escape leaves edit mode.
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useWidgetEditor.getState().setEditing(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  const placed = widgets.flatMap((widget) => {
    const def = getWidget(widget.kind)
    return def ? [{ widget, def, rect: clampToGrid(widget, grid) }] : []
  })

  // `isolate` keeps widget z-indexes (speech bubbles, the card being dragged) from rising above windows.
  return (
    <div className="pointer-events-none absolute inset-0 isolate">
      {editing && <GridGuide grid={grid} />}
      {placed.map(({ widget, def, rect }) => (
        <WidgetFrame
          key={widget.id}
          widget={widget}
          def={def}
          rect={rect}
          grid={grid}
          others={placed.filter((p) => p.widget.id !== widget.id).map((p) => p.rect)}
        />
      ))}
      {editing && (
        <div className="pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-elevated px-4 py-2 text-[0.82rem] shadow-window ring-1 ring-line glass">
          <span className="text-muted">Drag widgets to move them; use the corner to resize.</span>
          <button
            type="button"
            className="flex items-center gap-1 rounded-full bg-accent px-3 py-1 font-medium text-accent-fg hover:brightness-110"
            onClick={() => useWidgetEditor.getState().setEditing(false)}
          >
            <Check size={14} /> Done
          </button>
        </div>
      )}
    </div>
  )
}
