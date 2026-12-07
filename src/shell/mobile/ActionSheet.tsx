import { Check } from 'lucide-react'
import { cn } from '@/lib/format'
import { useContextMenu } from '@/os/ui/contextMenu'

/** The mobile form of the context menu: the same items, as a sheet from the bottom of the screen. */
export function ActionSheet() {
  const menu = useContextMenu((s) => s.menu)
  const close = useContextMenu((s) => s.close)
  if (!menu) return null
  const items = menu.items.filter((item, i) => {
    if (!('separator' in item)) return true
    const prev = menu.items[i - 1]
    return i > 0 && i < menu.items.length - 1 && !(prev && 'separator' in prev)
  })
  return (
    <div
      className="fixed inset-0 z-[10000] flex flex-col justify-end bg-black/40"
      onClick={close}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        role="menu"
        className="animate-slide-up rounded-t-3xl bg-elevated px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] text-fg shadow-window"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-line-strong" />
        {items.map((item, index) => {
          if ('separator' in item) return <div key={index} className="mx-2 my-1 h-px bg-line" />
          const Icon = item.icon
          return (
            <button
              key={index}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                close()
                item.action()
              }}
              className={cn(
                'flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[1rem] active:bg-hover disabled:opacity-35',
                item.danger && 'text-red-400',
              )}
            >
              <span className="flex w-5 justify-center">
                {item.checked ? <Check size={18} /> : Icon ? <Icon size={18} /> : null}
              </span>
              <span className="flex-1">{item.label}</span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={close}
          className="mt-1 h-12 w-full rounded-xl bg-hover text-[1rem] font-semibold"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
