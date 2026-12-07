import {
  Suspense,
  useCallback,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Columns2, Loader2, Maximize2, Minus, PanelLeft, PanelRight, X } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import { useContextMenu, separator } from '@/os/ui/contextMenu'
import { WindowContext } from '@/os/windows/context'
import { clampBounds, effectiveBounds, useWindows, type Bounds, type WindowMode } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { AppErrorBoundary } from './AppErrorBoundary'
import { WindowResizeHandles, type ResizeEdge } from './WindowResizeHandles'
import { WindowTitleBar } from './WindowTitleBar'

/** Distance from a screen edge (px) that triggers snapping while dragging. */
const SNAP_THRESHOLD = 6

type Interaction = { kind: 'drag' | 'resize'; bounds: Bounds; snap: WindowMode | null }

function snapTarget(x: number, y: number): WindowMode | null {
  if (y <= SNAP_THRESHOLD) return 'maximized'
  if (x <= SNAP_THRESHOLD) return 'snap-left'
  if (x >= window.innerWidth - SNAP_THRESHOLD) return 'snap-right'
  return null
}

export function Window({ id }: { id: string }) {
  const win = useWindows((s) => s.windows.find((w) => w.id === id))
  const focused = useWindows((s) => s.focusedId === id)
  const area = useWindows((s) => s.area)
  const actions = useWindows.getState()
  const [interaction, setInteraction] = useState<Interaction | null>(null)
  const interactionRef = useRef<Interaction | null>(null)

  const update = useCallback((next: Interaction | null) => {
    interactionRef.current = next
    setInteraction(next)
  }, [])

  const app = win ? getApp(win.appId) : undefined
  if (!win || !app) return null

  const bounds = interaction?.bounds ?? effectiveBounds(win, area)
  const isTiled = win.mode !== 'normal'

  const startDrag = (event: ReactPointerEvent) => {
    if (event.button !== 0) return
    const target = event.currentTarget as HTMLElement
    const startX = event.clientX
    const startY = event.clientY
    let origin = bounds
    let restored = !isTiled
    target.setPointerCapture(event.pointerId)

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (!interactionRef.current && Math.hypot(dx, dy) < 4) return
      if (!restored) {
        // Dragging a maximized/snapped window pops it back to its normal size under the cursor.
        const ratio = (startX - origin.x) / origin.width
        origin = { ...win.bounds, x: Math.round(startX - win.bounds.width * ratio), y: 0 }
        restored = true
      }
      const next = clampBounds({ ...origin, x: origin.x + dx, y: origin.y + dy }, app.minSize, area)
      update({ kind: 'drag', bounds: next, snap: snapTarget(e.clientX, e.clientY) })
    }
    const onUp = () => {
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
      const final = interactionRef.current
      if (final) {
        actions.setBounds(id, final.bounds)
        if (final.snap) actions.setMode(id, final.snap)
      }
      update(null)
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
  }

  const startResize = (edge: ResizeEdge, event: ReactPointerEvent) => {
    if (event.button !== 0) return
    event.stopPropagation()
    actions.focus(id)
    const target = event.currentTarget as HTMLElement
    const startX = event.clientX
    const startY = event.clientY
    const origin = bounds
    const { minSize } = app
    target.setPointerCapture(event.pointerId)

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      let { x, y, width, height } = origin
      if (edge.includes('e')) width = Math.max(minSize.width, Math.min(origin.width + dx, area.width - origin.x))
      if (edge.includes('s')) height = Math.max(minSize.height, Math.min(origin.height + dy, area.height - origin.y))
      if (edge.includes('w')) {
        width = Math.max(minSize.width, origin.width - Math.max(dx, -origin.x))
        x = origin.x + origin.width - width
      }
      if (edge.includes('n')) {
        height = Math.max(minSize.height, origin.height - Math.max(dy, -origin.y))
        y = origin.y + origin.height - height
      }
      update({ kind: 'resize', bounds: { x, y, width, height }, snap: null })
    }
    const onUp = () => {
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
      if (interactionRef.current) actions.setBounds(id, interactionRef.current.bounds)
      update(null)
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
  }

  const openTitleMenu = (event: ReactMouseEvent) => {
    event.preventDefault()
    useContextMenu.getState().open(event.clientX, event.clientY, [
      { label: 'Minimize', icon: Minus, action: () => actions.minimize(id) },
      {
        label: win.mode === 'maximized' ? 'Restore' : 'Maximize',
        icon: Maximize2,
        action: () => actions.toggleMaximize(id),
      },
      { label: 'Snap left', icon: PanelLeft, shortcut: 'Ctrl+Alt+←', action: () => actions.setMode(id, 'snap-left') },
      {
        label: 'Snap right',
        icon: PanelRight,
        shortcut: 'Ctrl+Alt+→',
        action: () => actions.setMode(id, 'snap-right'),
      },
      { label: 'Restore to window', icon: Columns2, disabled: !isTiled, action: () => actions.setMode(id, 'normal') },
      separator,
      { label: 'Close', icon: X, shortcut: 'Alt+F4', danger: true, action: () => void actions.requestClose(id) },
    ])
  }

  const snapPreview = interaction?.snap ? effectiveBounds({ ...win, mode: interaction.snap }, area) : null
  const AppComponent = app.component

  return (
    <>
      {snapPreview && (
        <div
          className="pointer-events-none fixed rounded-2xl border border-accent/50 bg-accent/10 transition-all duration-150"
          style={{
            left: snapPreview.x + 6,
            top: snapPreview.y + 6,
            width: snapPreview.width - 12,
            height: snapPreview.height - 12,
            zIndex: win.z - 1,
          }}
        />
      )}
      <section
        role="dialog"
        aria-label={win.title}
        data-minimized={win.minimized}
        data-interacting={interaction !== null}
        onPointerDownCapture={() => actions.focus(id)}
        className={cn(
          'fx-window animate-window-in glass absolute bg-surface text-fg',
          win.mode === 'maximized' ? 'rounded-none' : 'rounded-xl',
          focused ? 'shadow-window' : 'shadow-lg ring-1 ring-line',
        )}
        style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height, zIndex: win.z }}
      >
        {/* Content is clipped separately so the resize handles can sit on (and just outside) the rounded edge. */}
        <div className="flex h-full flex-col overflow-hidden rounded-[inherit]">
          <WindowTitleBar
            appId={win.appId}
            title={win.title}
            focused={focused}
            maximized={win.mode === 'maximized'}
            onPointerDown={startDrag}
            onDoubleClick={() => actions.toggleMaximize(id)}
            onContextMenu={openTitleMenu}
            onMinimize={() => actions.minimize(id)}
            onToggleMaximize={() => actions.toggleMaximize(id)}
            onClose={() => void actions.requestClose(id)}
          />
          <div className="fx-app-surface relative min-h-0 flex-1 border-t border-line">
            <WindowContext.Provider value={id}>
              <AppErrorBoundary appName={app.name}>
                <Suspense fallback={<AppLoading />}>
                  <AppComponent windowId={id} params={win.params} />
                </Suspense>
              </AppErrorBoundary>
            </WindowContext.Provider>
          </div>
        </div>
        {win.mode !== 'maximized' && <WindowResizeHandles onStart={startResize} />}
      </section>
    </>
  )
}

function AppLoading() {
  return (
    <div className="flex h-full items-center justify-center text-faint">
      <Loader2 size={20} className="animate-spin" />
    </div>
  )
}
