import { isAppId, type AppId } from '@shared/apps'
import type { ActivityEvent } from '@shared/adminInsights'
import { useAccount } from './auth'
import { useWindows } from './windows/store'
import { activeElapsed } from './activityClock'

/** Best-effort aggregate telemetry. No content, titles, keystrokes, or URLs leave the browser. */
export function startActivityTracking(): () => void {
  const accountId = useAccount.getState().user?.id
  if (!accountId) return () => undefined
  let previous = performance.now()
  let lastInput = previous
  let foreground = !document.hidden && document.hasFocus()
  const pending = new Map<AppId, ActivityEvent>()
  let appId: AppId | null = null
  let sending = false
  const add = (id: AppId, opens: number, activeMs: number) => {
    const event = pending.get(id) ?? { appId: id, opens: 0, activeMs: 0 }
    event.opens = Math.min(20, event.opens + opens)
    event.activeMs += activeMs
    pending.set(id, event)
  }
  const sample = () => {
    const now = performance.now()
    if (appId) {
      const elapsed = activeElapsed(previous, now, lastInput, foreground)
      if (elapsed > 0) add(appId, 0, elapsed)
    }
    previous = now
  }
  const flush = (unloading = false) => {
    sample()
    if (useAccount.getState().user?.id !== accountId) {
      pending.clear()
      return
    }
    if ((!unloading && sending) || !pending.size) return
    // Keep batches bounded after a network stall or unusually many launches.
    let remainingMs = 60_000,
      remainingOpens = 20
    const events: ActivityEvent[] = []
    for (const event of pending.values()) {
      const activeMs = Math.min(remainingMs, Math.floor(event.activeMs)),
        opens = Math.min(remainingOpens, event.opens)
      remainingMs -= activeMs
      remainingOpens -= opens
      if (activeMs || opens) events.push({ appId: event.appId, activeMs, opens })
    }
    pending.clear()
    if (!events.length) return
    sending = true
    // Telemetry errors never interrupt work or trigger account navigation.
    void fetch('/api/activity', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
      keepalive: unloading,
    })
      .catch(() => undefined)
      .finally(() => {
        sending = false
      })
  }
  const focusedApp = () => {
    const state = useWindows.getState()
    const win = state.windows.find((w) => w.id === state.focusedId && !w.minimized)
    return win && isAppId(win.appId) ? win.appId : null
  }
  const unsubscribe = useWindows.subscribe((state, before) => {
    sample()
    for (const win of state.windows) {
      if (!before.windows.some((w) => w.id === win.id) && isAppId(win.appId)) add(win.appId, 1, 0)
    }
    appId = focusedApp()
  })
  appId = focusedApp()
  // Restored windows are opens in this browser visit, even when restored before the effect mounts.
  for (const win of useWindows.getState().windows) if (isAppId(win.appId)) add(win.appId, 1, 0)
  const input = () => {
    sample()
    lastInput = performance.now()
  }
  const visibility = () => {
    sample()
    foreground = !document.hidden && document.hasFocus()
    if (foreground) lastInput = performance.now()
    else flush(true)
  }
  const pagehide = () => flush(true)
  const inputEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
  for (const event of inputEvents) window.addEventListener(event, input, { passive: true })
  window.addEventListener('focus', visibility)
  window.addEventListener('blur', visibility)
  window.addEventListener('pagehide', pagehide)
  document.addEventListener('visibilitychange', visibility)
  const sampleTimer = setInterval(sample, 10_000)
  const sendTimer = setInterval(() => flush(), 30_000)
  return () => {
    flush(true)
    unsubscribe()
    clearInterval(sampleTimer)
    clearInterval(sendTimer)
    for (const event of inputEvents) window.removeEventListener(event, input)
    window.removeEventListener('focus', visibility)
    window.removeEventListener('blur', visibility)
    window.removeEventListener('pagehide', pagehide)
    document.removeEventListener('visibilitychange', visibility)
  }
}
