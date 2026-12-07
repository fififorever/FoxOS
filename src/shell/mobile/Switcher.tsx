import { X } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import { useWindows } from '@/os/windows/store'
import { AppIcon } from '@/shell/ui/AppIcon'

/** Open apps as cards: tap one to go back to it, or close it. */
export function Switcher({
  activeId,
  onPick,
  onClose,
}: {
  activeId: string | null
  onPick: (id: string) => void
  onClose: () => void
}) {
  // Select the stable array and sort here: a selector returning a new array re-renders forever.
  const all = useWindows((s) => s.windows)
  const windows = [...all].sort((a, b) => b.z - a.z)
  const close = (id: string) => void useWindows.getState().requestClose(id)
  return (
    <div
      className="animate-fade-in fixed inset-0 z-[8400] flex flex-col bg-black/80 pt-[env(safe-area-inset-top)] pb-[calc(env(safe-area-inset-bottom)+72px)] text-white backdrop-blur-md"
      onClick={onClose}
    >
      <header className="flex h-14 items-center justify-between px-4">
        <h2 className="text-[1.1rem] font-semibold">Open apps</h2>
        {windows.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              windows.forEach((w) => close(w.id))
            }}
            className="h-9 rounded-full bg-white/10 px-4 text-[0.88rem]"
          >
            Close all
          </button>
        )}
      </header>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4" onClick={(e) => e.stopPropagation()}>
        {windows.length === 0 && <p className="pt-16 text-center text-white/60">No apps open.</p>}
        {windows.map((w) => {
          const app = getApp(w.appId)
          if (!app) return null
          return (
            <div
              key={w.id}
              className={`flex items-center gap-3 rounded-2xl bg-white/10 p-3 ${w.id === activeId ? 'ring-2 ring-accent' : ''}`}
            >
              <button
                type="button"
                onClick={() => onPick(w.id)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <AppIcon appId={app.id} size={44} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{app.name}</span>
                  <span className="block truncate text-[0.82rem] text-white/60">{w.title}</span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Close ${app.name}`}
                onClick={() => close(w.id)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"
              >
                <X size={18} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
