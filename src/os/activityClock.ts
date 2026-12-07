/** Count only the foreground interval before the idle cutoff. Long timer gaps imply suspension. */
export function activeElapsed(previous: number, now: number, lastInput: number, foreground: boolean): number {
  if (!foreground || now - previous > 20_000 || now < previous) return 0
  return Math.max(0, Math.min(now, lastInput + 60_000) - previous)
}
