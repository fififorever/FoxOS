import { useEffect } from 'react'

const HOLD_MS = 500
const SLOP = 10

/**
 * Long-press opens the same menus as right-click. iOS Safari never fires `contextmenu` on touch,
 * so after a still 500 ms hold we dispatch one at the finger. Android does fire its own; whichever
 * comes first wins and the other is swallowed, so a menu never opens twice.
 */
export function useLongPressContextMenu() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let start: { x: number; y: number; target: EventTarget | null } | null = null
    let firedAt = Number.NEGATIVE_INFINITY

    const cancel = () => {
      if (timer) clearTimeout(timer)
      timer = null
      start = null
    }
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return cancel()
      const t = e.touches[0]
      start = { x: t.clientX, y: t.clientY, target: e.target }
      timer = setTimeout(() => {
        if (!start?.target) return
        const editable = (start.target as HTMLElement).closest?.('input, textarea, [contenteditable="true"]')
        if (editable) return cancel()
        firedAt = performance.now()
        start.target.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: start.x,
            clientY: start.y,
            button: 2,
          }),
        )
        cancel()
      }, HOLD_MS)
    }
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (start && t && Math.hypot(t.clientX - start.x, t.clientY - start.y) > SLOP) cancel()
    }
    const onNativeMenu = (e: MouseEvent) => {
      if (!e.isTrusted) return
      // Ours already opened the menu: drop the browser's duplicate.
      if (performance.now() - firedAt < 1000) {
        e.preventDefault()
        e.stopPropagation()
      } else cancel()
    }
    const onClick = (e: MouseEvent) => {
      // The finger lifting after a long press shouldn't also "click" what it was on.
      if (performance.now() - firedAt < 600) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', cancel)
    window.addEventListener('touchcancel', cancel)
    window.addEventListener('contextmenu', onNativeMenu, true)
    window.addEventListener('click', onClick, true)
    return () => {
      cancel()
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', cancel)
      window.removeEventListener('touchcancel', cancel)
      window.removeEventListener('contextmenu', onNativeMenu, true)
      window.removeEventListener('click', onClick, true)
    }
  }, [])
}
