// Start/stop timer for minutes-based goals (ported from MedReminder's goalTimer.ts).
// Only the start timestamp is stored, so a reload or a closed window loses nothing.

const KEY = 'foxos:goal-timer'

export interface RunningTimer {
  goalId: string
  startedAt: number
}

/** Sessions shorter than this are treated as accidental taps. */
export const MIN_SESSION_MS = 10_000

export function getRunningTimer(): RunningTimer | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as RunningTimer
    return typeof parsed.goalId === 'string' && typeof parsed.startedAt === 'number' ? parsed : null
  } catch {
    return null
  }
}

export function startTimer(goalId: string): RunningTimer {
  const timer = { goalId, startedAt: Date.now() }
  try {
    localStorage.setItem(KEY, JSON.stringify(timer))
  } catch {
    // Storage unavailable: the timer still runs for this session.
  }
  return timer
}

/** Clears the timer and returns elapsed minutes (0.1 precision), or null if too short to count. */
export function stopTimer(timer: RunningTimer | null = getRunningTimer()): number | null {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  if (!timer) return null
  const elapsed = Date.now() - timer.startedAt
  if (elapsed < MIN_SESSION_MS) return null
  return Math.max(0.1, Math.round(elapsed / 6_000) / 10)
}

/** "mm:ss", or "h:mm:ss" past an hour. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return hours > 0 ? `${hours}:${mmss}` : mmss
}
