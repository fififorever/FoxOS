import { today } from '../../lib/dates'
import { RECORD_KINDS, type RecordKind } from '../personal/links'
import { loadPersonalData, projectLastActivity } from '../personal/services'
import { collectActivity, weeklyRecapFacts } from '../personal/stats'
import { ideaStore, memoryStore, projectStore } from '../personal/stores'
import { prepareSearch, searchGroups, searchGroupsFor } from '../search/service'
import { buildLocalAnswer, type LocalAnswer, type LocalSearchHit } from './localContent'

/** Reads existing FoxOS stores and formats an answer entirely on this device. */
export async function answerFoxLocally(question: string): Promise<LocalAnswer> {
  await loadPersonalData()
  await prepareSearch()
  return buildLocalAnswer(question, {
    today: today(),
    projects: projectStore.getState().items.map((p) => ({ ...p, lastActivity: projectLastActivity(p) })),
    ideas: ideaStore.getState().items,
    memories: memoryStore.getState().items,
    activity: collectActivity(),
    weeklyRecap: weeklyRecapFacts,
    search: (query, groups) =>
      searchGroupsFor(
        query,
        groups ?? searchGroups().filter((g) => !['Apps', 'Settings', 'Folders'].includes(g)),
        12,
      ).flatMap((r): LocalSearchHit[] => {
        const [kind, ...rest] = r.id.split(':')
        if (kind === 'fs')
          return r.subtitle ? [{ title: r.title, excerpt: r.subtitle, ref: { kind: 'file', id: r.subtitle } }] : []
        if (!(kind in RECORD_KINDS)) return []
        return [{ title: r.title, excerpt: r.subtitle ?? '', ref: { kind: kind as RecordKind, id: rest.join(':') } }]
      }),
  })
}
