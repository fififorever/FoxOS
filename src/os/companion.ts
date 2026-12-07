import { create } from 'zustand'
import { relativeDay, today } from '@/lib/dates'
import { kvGet, kvSet } from './kv'
import { launchApp } from './launch'
import { notify } from './notifications/store'
import { loadAll } from './personal/recordStore'
import { projectLastActivity } from './personal/services'
import { onThisDay } from './personal/stats'
import { capsuleStore, ideaStore, journalStore, memoryStore, projectStore } from './personal/stores'
import { getSettings } from './settings/store'
import { canUseApp } from './auth'

/**
 * The Fox companion: a small, optional resident of FoxOS. It speaks rarely, never nags and
 * never scores anything. Each kind of message has its own setting and a cooldown.
 */

type CompanionLine = { text: string; action?: { label: string; run: () => void } }

/** The latest thing Fox said, shown by the desktop widget. */
export const useCompanion = create<{ line: CompanionLine | null; say: (line: CompanionLine | null) => void }>(
  (set) => ({
    line: null,
    say: (line) => set({ line }),
  }),
)

const COOLDOWN_KEY = 'companion.lastSaid'
const ANNOUNCED_CAPSULES_KEY = 'companion.announcedCapsules'

function cooledDown(kind: string, days: number): boolean {
  const last = kvGet<Record<string, string>>(COOLDOWN_KEY, {})[kind]
  if (!last) return true
  return (new Date(today()).getTime() - new Date(last).getTime()) / 86_400_000 >= days
}

function markSaid(kind: string) {
  kvSet(COOLDOWN_KEY, { ...kvGet<Record<string, string>>(COOLDOWN_KEY, {}), [kind]: today() })
}

function speak(line: CompanionLine & { title?: string }) {
  useCompanion.getState().say(line)
  notify({ title: line.title ?? 'Fox', message: line.text, icon: 'fox', action: line.action, duration: 8000 })
}

function greeting(): string {
  const hour = new Date().getHours()
  const name = getSettings().userName
  if (hour < 5) return `Up late, ${name}?`
  if (hour < 12) return `Good morning, ${name}.`
  if (hour < 18) return `Good afternoon, ${name}.`
  return `Good evening, ${name}.`
}

export function welcome() {
  if (!getSettings().companionEnabled || !canUseApp('fox')) return
  useCompanion
    .getState()
    .say({ text: `${greeting()} Welcome back.`, action: { label: 'Spotlight', run: () => launchApp('spotlight') } })
}

async function check() {
  const s = getSettings()
  if (!s.companionEnabled || !canUseApp('fox')) return
  await loadAll(capsuleStore, projectStore, ideaStore, memoryStore, journalStore)

  if (s.notifyCapsules) {
    const announced = kvGet<string[]>(ANNOUNCED_CAPSULES_KEY, [])
    const ready = capsuleStore
      .getState()
      .items.filter((c) => c.unlockAt <= Date.now() && !c.openedAt && !announced.includes(c.id))
    if (ready.length) {
      kvSet(ANNOUNCED_CAPSULES_KEY, [...announced, ...ready.map((c) => c.id)])
      speak({
        title: 'Future Letters',
        text:
          ready.length === 1
            ? `"${ready[0].title || 'A future letter'}" is ready to open.`
            : `${ready.length} future letters are ready to open.`,
        action: { label: 'Open', run: () => launchApp('capsules', ready.length === 1 ? { id: ready[0].id } : {}) },
      })
      return // one message at a time
    }
  }

  if (s.notifyOnThisDay && cooledDown('onThisDay', 1)) {
    const memory = onThisDay().sort((a, b) => a.date.localeCompare(b.date))[0]
    if (memory) {
      markSaid('onThisDay')
      speak({
        text: `You have a memory from ${relativeDay(memory.date)}: "${memory.title}".`,
        action: { label: 'Remember', run: () => launchApp('memories', { id: memory.id }) },
      })
      return
    }
  }

  if (s.notifyIdeaInbox && cooledDown('ideaInbox', 3)) {
    const inbox = ideaStore.getState().items.filter((i) => i.status === 'inbox' && !i.archived).length
    if (inbox >= 3) {
      markSaid('ideaInbox')
      speak({
        text: `${inbox} ideas are waiting in your inbox, whenever you feel like it.`,
        action: { label: 'Ideas', run: () => launchApp('ideas') },
      })
      return
    }
  }

  const day = new Date().getDay()
  if (s.notifyWeeklyRecap && (day === 0 || day === 1) && new Date().getHours() >= 9 && cooledDown('weeklyRecap', 5)) {
    markSaid('weeklyRecap')
    speak({
      text: 'Your weekly recap is ready.',
      action: { label: 'Read it', run: () => launchApp('fox', { view: 'recap' }) },
    })
    return
  }

  if (s.notifyQuietProjects && cooledDown('quietProject', 7)) {
    const quiet = projectStore
      .getState()
      .items.filter((p) => p.status === 'active')
      .map((p) => ({ p, days: Math.floor((Date.now() - projectLastActivity(p)) / 86_400_000) }))
      .filter((x) => x.days >= 21)
      .sort((a, b) => b.days - a.days)[0]
    if (quiet) {
      markSaid('quietProject')
      speak({
        text: `"${quiet.p.name}" has been quiet for a while. No pressure; it's here when you want it.`,
        action: { label: 'Open', run: () => launchApp('projects', { id: quiet.p.id }) },
      })
    }
  }
}

/** Starts the companion a little after boot, then checks hourly. */
export function startCompanion(): () => void {
  welcome()
  const run = () => void check().catch((error) => console.error('Companion check failed', error))
  const first = setTimeout(run, 6000)
  const hourly = setInterval(run, 60 * 60 * 1000)
  return () => {
    clearTimeout(first)
    clearInterval(hourly)
  }
}
