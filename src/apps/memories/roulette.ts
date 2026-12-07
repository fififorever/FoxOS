import { daysBetween, relativeDay, today } from '@/lib/dates'
import type { Memory } from '@/os/personal/models'

/**
 * Picks a memory at random, favouring older and more important ones so the roulette
 * surfaces things you might have forgotten. Avoids repeating `lastId` when possible.
 */
export function pickMemory(memories: Memory[], lastId: string | null): Memory | null {
  const pool = memories.length > 1 ? memories.filter((m) => m.id !== lastId) : memories
  if (pool.length === 0) return null
  const weights = pool.map((m) => {
    const age = Math.max(0, daysBetween(m.date, today()))
    return m.importance * (1 + Math.log1p(age / 30))
  })
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i]
    if (roll <= 0) return pool[i]
  }
  return pool[pool.length - 1]
}

/** "3 years ago today", or a relative phrase like "2 months ago". */
export function whenPhrase(date: string): string {
  const now = today()
  if (date.slice(5) === now.slice(5) && date < now) {
    const years = Number(now.slice(0, 4)) - Number(date.slice(0, 4))
    return `${years} year${years === 1 ? '' : 's'} ago today`
  }
  const phrase = relativeDay(date)
  return phrase.charAt(0).toUpperCase() + phrase.slice(1)
}
