import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, Cpu, Globe, HardDrive, X } from 'lucide-react'
import type { StorageUsage } from '@shared/storage'
import { getApp } from '@/os/apps/registry'
import { fs, useFsVersion } from '@/os/fs/service'
import { useNotes } from '@/os/notes/store'
import { storage } from '@/os/storage'
import { SESSION_START } from '@/os/system'
import { useWindows } from '@/os/windows/store'
import { cn, formatBytes, formatDuration } from '@/lib/format'
import { AppIcon } from '@/shell/ui/AppIcon'
import { IconButton } from '@/shell/ui/controls'
import { Sparkline } from '@/shell/ui/Sparkline'

type ChromeMemory = { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }

/** Measures the page's real frame rate over the last second. */
function useFrameRate(): number[] {
  const [samples, setSamples] = useState<number[]>([])
  useEffect(() => {
    let frames = 0
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      frames++
      if (now - last >= 1000) {
        const fps = Math.round((frames * 1000) / (now - last))
        setSamples((s) => [...s.slice(-59), fps])
        frames = 0
        last = now
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return samples
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-hover p-3">
      <div className="text-[0.72rem] text-faint">{label}</div>
      <div className="mt-0.5 text-[1.15rem] font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-[0.7rem] text-faint">{hint}</div>}
    </div>
  )
}

function Panel({
  title,
  icon,
  badge,
  children,
}: {
  title: string
  icon: ReactNode
  badge: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-line p-3">
      <header className="mb-2.5 flex items-center gap-2">
        <span className="text-accent">{icon}</span>
        <h2 className="text-[0.86rem] font-semibold">{title}</h2>
        <span className="ml-auto rounded-full bg-hover px-2 py-0.5 text-[0.66rem] font-medium tracking-wide text-faint uppercase">
          {badge}
        </span>
      </header>
      {children}
    </section>
  )
}

export function MonitorApp() {
  useFsVersion((s) => s.version)
  const windows = useWindows((s) => s.windows)
  const focusedId = useWindows((s) => s.focusedId)
  const notes = useNotes((s) => s.notes.length)
  const [now, setNow] = useState(Date.now())
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  const [memory, setMemory] = useState<number[]>([])
  const fps = useFrameRate()
  const memoryInfo = useRef<ChromeMemory | undefined>(undefined)

  useEffect(() => {
    const refresh = () => {
      setNow(Date.now())
      // performance.memory is a non-standard Chromium API; other browsers don't expose heap usage.
      memoryInfo.current = (performance as Performance & { memory?: ChromeMemory }).memory
      if (memoryInfo.current) setMemory((m) => [...m.slice(-59), memoryInfo.current!.usedJSHeapSize])
    }
    refresh()
    const timer = setInterval(refresh, 1000)
    return () => clearInterval(timer)
  }, [])

  const usageTick = Math.floor(now / 10_000)
  useEffect(() => {
    void storage()
      .usage()
      .then(setUsage)
      .catch(() => setUsage({ usedBytes: null, quotaBytes: null }))
  }, [usageTick])

  const stats = fs.stats()
  const apps = new Set(windows.map((w) => w.appId))
  const driver = storage()
  const heap = memoryInfo.current

  return (
    <div className="h-full space-y-3 overflow-y-auto p-4">
      <Panel title="FoxOS session" icon={<Activity size={16} />} badge="Internal">
        <div className="grid grid-cols-4 gap-2">
          <Stat label="Uptime" value={formatDuration(now - SESSION_START)} hint="since this page loaded" />
          <Stat label="Open windows" value={windows.length} />
          <Stat label="Running apps" value={apps.size} />
          <Stat label="Minimized" value={windows.filter((w) => w.minimized).length} />
        </div>
      </Panel>

      <Panel title="Processes" icon={<Cpu size={16} />} badge="Internal">
        {windows.length === 0 ? (
          <div className="py-3 text-center text-[0.8rem] text-faint">No windows open</div>
        ) : (
          <table className="w-full text-[0.8rem]">
            <thead className="text-left text-[0.72rem] text-faint">
              <tr>
                <th className="pb-1 font-medium">PID</th>
                <th className="pb-1 font-medium">Window</th>
                <th className="pb-1 font-medium">State</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {windows.map((w, i) => (
                <tr key={w.id} className="border-t border-line">
                  <td className="py-1.5 text-faint tabular-nums">{i + 1}</td>
                  <td className="py-1.5">
                    <span className="flex items-center gap-2">
                      <AppIcon appId={w.appId} size={18} />
                      <span className="truncate">{w.title}</span>
                      <span className="text-faint">{getApp(w.appId)?.name !== w.title && getApp(w.appId)?.name}</span>
                    </span>
                  </td>
                  <td className={cn('py-1.5', w.id === focusedId ? 'text-accent' : 'text-muted')}>
                    {w.minimized ? 'Minimized' : w.id === focusedId ? 'Focused' : w.mode === 'normal' ? 'Open' : w.mode}
                  </td>
                  <td className="py-1.5 text-right">
                    <IconButton
                      aria-label={`End ${w.title}`}
                      title="End task"
                      onClick={() => useWindows.getState().close(w.id)}
                      className="hover:text-red-400"
                    >
                      <X size={14} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel
        title="Storage"
        icon={<HardDrive size={16} />}
        badge={driver.backend === 'mariadb' ? 'Real · server' : 'Real · browser'}
      >
        <div className="grid grid-cols-4 gap-2">
          <Stat label="Files" value={stats.files} hint={`${stats.dirs} folders`} />
          <Stat label="Notes" value={notes} />
          <Stat label="Filesystem data" value={formatBytes(stats.bytes)} hint="sum of file sizes" />
          <Stat
            label={driver.backend === 'mariadb' ? 'MariaDB tables' : 'Origin storage'}
            value={formatBytes(usage?.usedBytes)}
            hint={
              usage?.quotaBytes
                ? `of ${formatBytes(usage.quotaBytes)} quota`
                : driver.backend === 'mariadb'
                  ? 'data + index size'
                  : undefined
            }
          />
        </div>
        <div className="mt-2 text-[0.72rem] text-faint">Backend: {driver.description}</div>
      </Panel>

      <Panel title="Browser" icon={<Globe size={16} />} badge="Real">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-hover p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[0.72rem] text-faint">Frame rate</span>
              <span className="text-[1.05rem] font-semibold tabular-nums">{fps.at(-1) ?? '–'} fps</span>
            </div>
            <Sparkline values={fps} max={Math.max(60, ...fps)} className="h-16 w-full" />
          </div>
          <div className="rounded-xl bg-hover p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[0.72rem] text-faint">JS heap</span>
              <span className="text-[1.05rem] font-semibold tabular-nums">
                {heap ? formatBytes(heap.usedJSHeapSize) : 'Unavailable'}
              </span>
            </div>
            {heap ? (
              <Sparkline values={memory} max={heap.totalJSHeapSize} className="h-16 w-full" />
            ) : (
              <div className="flex h-16 items-center text-[0.74rem] text-faint">
                This browser does not expose memory usage to web pages.
              </div>
            )}
          </div>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Stat
            label="Logical CPU cores"
            value={navigator.hardwareConcurrency || 'Unknown'}
            hint="reported by the browser"
          />
          <Stat
            label="Device memory"
            value={
              'deviceMemory' in navigator
                ? `≥ ${(navigator as Navigator & { deviceMemory: number }).deviceMemory} GB`
                : 'Unknown'
            }
            hint="rounded by the browser"
          />
          <Stat
            label="Viewport"
            value={`${window.innerWidth}×${window.innerHeight}`}
            hint={`device pixel ratio ${window.devicePixelRatio}`}
          />
        </div>
        <p className="mt-2 text-[0.72rem] text-faint">
          Web pages cannot read real CPU load or system RAM, so FoxOS does not show them.
        </p>
      </Panel>
    </div>
  )
}
