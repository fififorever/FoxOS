import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { useContextMenu } from '@/os/ui/contextMenu'
import { cn } from '@/lib/format'

/** Single global context menu. Closes on outside click, Escape, blur or resize. */
export function ContextMenu() {
  const menu = useContextMenu((s) => s.menu)
  const close = useContextMenu((s) => s.close)
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [active, setActive] = useState(-1)

  useLayoutEffect(() => {
    if (!menu || !ref.current) return
    const { width, height } = ref.current.getBoundingClientRect()
    setPosition({
      x: Math.min(menu.x, window.innerWidth - width - 6),
      y: menu.y + height > window.innerHeight - 6 ? Math.max(6, menu.y - height) : menu.y,
    })
    setActive(-1)
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const actionable = menu.items
      .map((item, i) => ('separator' in item || item.disabled ? -1 : i))
      .filter((i) => i >= 0)
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((current) => {
          const pos = actionable.indexOf(current)
          const next = e.key === 'ArrowDown' ? pos + 1 : pos <= 0 ? actionable.length - 1 : pos - 1
          return actionable[next % actionable.length] ?? -1
        })
      } else if (e.key === 'Enter') {
        e.preventDefault()
        setActive((current) => {
          const item = menu.items[current]
          if (item && !('separator' in item)) {
            close()
            item.action()
          }
          return current
        })
      } else return
      e.stopPropagation()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [menu, close])

  if (!menu) return null

  return (
    <div
      ref={ref}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      className="animate-pop-in glass fixed z-[10000] min-w-52 rounded-xl bg-elevated p-1 text-fg shadow-window"
      style={{ left: position.x, top: position.y }}
    >
      {menu.items.map((item, index) => {
        if ('separator' in item) {
          // Skip leading/duplicate separators produced by conditional menu builders.
          const prev = menu.items[index - 1]
          if (index === 0 || index === menu.items.length - 1 || (prev && 'separator' in prev)) return null
          return <div key={index} className="mx-2 my-1 h-px bg-line" />
        }
        const Icon = item.icon
        return (
          <button
            key={index}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onMouseEnter={() => setActive(index)}
            onClick={() => {
              close()
              item.action()
            }}
            className={cn(
              'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[0.84rem] disabled:opacity-35',
              active === index &&
                !item.disabled &&
                (item.danger ? 'bg-red-500/90 text-white' : 'bg-accent text-accent-fg'),
              item.danger && active !== index && 'text-red-400',
            )}
          >
            <span className="flex w-4 justify-center">
              {item.checked ? <Check size={14} /> : Icon ? <Icon size={14} /> : null}
            </span>
            <span className="flex-1">{item.label}</span>
            {item.shortcut && <span className="text-[0.72rem] opacity-60">{item.shortcut}</span>}
          </button>
        )
      })}
    </div>
  )
}
