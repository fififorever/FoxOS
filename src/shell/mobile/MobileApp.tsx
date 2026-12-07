import { Suspense } from 'react'
import { ChevronLeft, Loader2, X } from 'lucide-react'
import { getApp } from '@/os/apps/registry'
import { WindowContext } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { AppErrorBoundary } from '@/shell/window/AppErrorBoundary'
import { AppIcon } from '@/shell/ui/AppIcon'

/**
 * One app, full screen. The same providers a desktop window gives its app, plus the `app`
 * container that the apps' narrow layouts (`@max-*\/app:` classes) respond to, matching
 * the same responsive surface used inside desktop windows.
 */
export function MobileApp({ id, onHome }: { id: string; onHome: () => void }) {
  const win = useWindows((s) => s.windows.find((w) => w.id === id))
  const app = win ? getApp(win.appId) : undefined
  if (!win || !app) return null
  const AppComponent = app.component
  return (
    <div className="flex h-full flex-col bg-surface-solid text-fg">
      <header className="flex shrink-0 items-center gap-1 border-b border-line px-1.5 pt-[env(safe-area-inset-top)]">
        <button
          type="button"
          aria-label="Home"
          onClick={onHome}
          className="flex h-12 w-11 items-center justify-center rounded-full text-accent active:bg-hover"
        >
          <ChevronLeft size={24} />
        </button>
        <AppIcon appId={app.id} size={24} />
        <h1 className="min-w-0 flex-1 truncate px-1.5 text-[0.98rem] font-semibold">{win.title}</h1>
        <button
          type="button"
          aria-label={`Close ${app.name}`}
          onClick={() => void useWindows.getState().requestClose(id)}
          className="flex h-12 w-11 items-center justify-center rounded-full text-muted active:bg-hover"
        >
          <X size={20} />
        </button>
      </header>
      <div className="fx-app-surface relative min-h-0 flex-1">
        <WindowContext.Provider value={id}>
          <AppErrorBoundary appName={app.name}>
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-faint">
                  <Loader2 size={20} className="animate-spin" />
                </div>
              }
            >
              <AppComponent windowId={id} params={win.params} />
            </Suspense>
          </AppErrorBoundary>
        </WindowContext.Provider>
      </div>
    </div>
  )
}
