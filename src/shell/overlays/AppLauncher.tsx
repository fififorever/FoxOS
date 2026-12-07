import { useMemo, useRef, useState, type ReactNode } from 'react'
import { LogOut, Power, Search, Settings as SettingsIcon } from 'lucide-react'
import { signOutInteractive } from '@/os/accountActions'
import { getApp, isAppAvailable, launchIdForSearch, listApps } from '@/os/apps/registry'
import type { AppCategory, AppDefinition } from '@/os/apps/types'
import { useAccount } from '@/os/auth'
import { flushEverything } from '@/os/flush'
import { useSettings } from '@/os/settings/store'
import { useShell } from '@/os/ui/shell'
import { recentApps, taskbarReserve, useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { FoxLogo } from '../FoxLogo'
import { AppIcon } from '../ui/AppIcon'
import { useOverlayDismiss } from './useOverlayDismiss'

const CATEGORY_ORDER: AppCategory[] = [
  'Personal',
  'Care',
  'Productivity',
  'Developer',
  'Utilities',
  'Playful',
  'System',
]

function AppTile({ app, onLaunch }: { app: AppDefinition; onLaunch: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onLaunch(app.id)}
      title={app.description}
      className="flex flex-col items-center gap-1.5 rounded-xl p-2 text-center transition hover:bg-hover"
    >
      <AppIcon appId={app.id} size={40} />
      <span className="w-full truncate text-[0.76rem] text-fg">{app.name}</span>
    </button>
  )
}

export async function restartFoxOS() {
  await flushEverything()
  location.reload()
}

export function AppLauncher() {
  const open = useShell((s) => s.overlay === 'launcher')
  return open ? <LauncherPanel /> : null
}

function LauncherPanel() {
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const settings = useSettings((s) => s.settings)
  const account = useAccount((s) => s.user)
  useOverlayDismiss(ref, true)

  const apps = useMemo(() => listApps().sort((a, b) => a.name.localeCompare(b.name)), [account])
  const q = query.trim().toLowerCase()
  // Name matches rank above description/keyword matches, so "journal" opens Journal, not Developer.
  const rank = (a: AppDefinition) => {
    const name = a.name.toLowerCase()
    if (name === q) return 0
    if (name.startsWith(q)) return 1
    if (name.includes(q)) return 2
    return [a.description, ...(a.keywords ?? [])].some((f) => f.toLowerCase().includes(q)) ? 3 : -1
  }
  const filtered = q
    ? apps
        .map((a) => ({ a, r: rank(a) }))
        .filter((x) => x.r >= 0)
        .sort((x, y) => x.r - y.r)
        .map((x) => x.a)
    : apps
  const recent = recentApps()
    .map((id) => getApp(id))
    .filter((a): a is AppDefinition => !!a && !a.hidden && isAppAvailable(a))
    .slice(0, 6)

  const launch = (id: string) => {
    useWindows.getState().launch(launchIdForSearch(id, query))
    useShell.getState().close()
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Launcher"
      className={cn(
        'animate-slide-up glass fixed z-[8600] flex max-h-[min(620px,calc(100vh-100px))] w-[560px] flex-col rounded-2xl bg-elevated text-fg shadow-window',
        settings.taskbarAlign === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-2',
      )}
      style={{ bottom: taskbarReserve() + 4 }}
    >
      <div className="p-4 pb-2">
        <label className="flex h-10 items-center gap-2 rounded-xl bg-input px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
          <Search size={16} className="text-faint" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && filtered[0] && launch(filtered[0].id)}
            placeholder="Search apps"
            className="flex-1 bg-transparent text-[0.9rem] outline-none placeholder:text-faint"
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        {q ? (
          <Section title="Results">
            {filtered.length === 0 ? (
              <div className="col-span-5 py-6 text-center text-[0.84rem] text-faint">No apps match "{query}"</div>
            ) : (
              filtered.map((app) => <AppTile key={app.id} app={app} onLaunch={launch} />)
            )}
          </Section>
        ) : (
          <>
            {recent.length > 0 && (
              <Section title="Recent">
                {recent.map((app) => (
                  <AppTile key={app.id} app={app} onLaunch={launch} />
                ))}
              </Section>
            )}
            {CATEGORY_ORDER.map((category) => {
              const inCategory = apps.filter((a) => a.category === category)
              return inCategory.length === 0 ? null : (
                <Section key={category} title={category}>
                  {inCategory.map((app) => (
                    <AppTile key={app.id} app={app} onLaunch={launch} />
                  ))}
                </Section>
              )
            })}
          </>
        )}
      </div>

      <div className="flex items-center justify-between rounded-b-2xl border-t border-line bg-hover px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/20 text-accent">
            <FoxLogo size={18} />
          </span>
          <div className="leading-tight">
            <div className="text-[0.84rem] font-medium">{settings.userName}</div>
            <div className="text-[0.7rem] text-faint">{account ? 'FoxOS account' : 'Local mode'}</div>
          </div>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            title="Settings"
            aria-label="Settings"
            onClick={() => launch('settings')}
            className="rounded-lg p-2 text-muted hover:bg-hover hover:text-fg"
          >
            <SettingsIcon size={16} />
          </button>
          {account && (
            <button
              type="button"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => {
                useShell.getState().close()
                void signOutInteractive()
              }}
              className="rounded-lg p-2 text-muted hover:bg-hover hover:text-fg"
            >
              <LogOut size={16} />
            </button>
          )}
          <button
            type="button"
            title="Restart FoxOS"
            aria-label="Restart FoxOS"
            onClick={() => void restartFoxOS()}
            className="rounded-lg p-2 text-muted hover:bg-hover hover:text-fg"
          >
            <Power size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-2">
      <h3 className="mb-1 px-1 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{title}</h3>
      <div className="grid grid-cols-5 gap-1">{children}</div>
    </section>
  )
}
