import { useEffect, type RefObject } from 'react'
import { useShell } from '@/os/ui/shell'

/** Closes an overlay on outside click or Escape, preserving clicks on its toggle. */
export function useOverlayDismiss(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onDismiss?: () => void,
  toggleSelector = '[data-overlay-toggle]',
) {
  useEffect(() => {
    if (!active) return
    const close = onDismiss ?? useShell.getState().close
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement
      if (!ref.current?.contains(target) && !target.closest(toggleSelector)) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [ref, active, onDismiss, toggleSelector])
}
