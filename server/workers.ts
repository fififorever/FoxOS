/**
 * Background workers (care and anime) run their ticks through here so shutdown can wait for
 * the ones in flight. Otherwise a restart can cut a tick off between sending a notification and
 * saving that it was sent, and the next process sends it again.
 */
const inFlight = new Set<Promise<void>>()
let draining = false

/** Starts one worker tick, unless the server is shutting down. */
export function runTick(name: string, tick: () => Promise<void>): void {
  if (draining) return
  const run: Promise<void> = tick()
    .catch((error) => console.error(`[${name}] tick failed`, error))
    .finally(() => inFlight.delete(run))
  inFlight.add(run)
}

/** Stops new ticks and resolves once the running ones have finished. */
export async function drainWorkers(): Promise<void> {
  draining = true
  await Promise.allSettled([...inFlight])
}
