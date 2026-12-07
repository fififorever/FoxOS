import { describeSchedule } from '@shared/care/schedule'
import { formatInTimezone } from '@shared/care/timezone'
import { openRecord, RECORD_KINDS, type RecordKind } from '../personal/links'
import { matchesQuery, registerSearchProvider, snippetAround, type SearchResult } from '../search/service'
import { careTimezone, scheduleOf } from './services'
import { appointmentStore, checkInStore, goalStore, medicationStore } from './stores'

function result(
  kind: RecordKind,
  id: string,
  group: string,
  title: string,
  subtitle: string,
  time: number,
): SearchResult {
  return {
    id: `${kind}:${id}`,
    group,
    title,
    subtitle,
    icon: RECORD_KINDS[kind].icon,
    appId: RECORD_KINDS[kind].appId,
    time,
    open: () => openRecord({ kind, id }),
  }
}

/** Care records in global search (and therefore in Fox's search_everything tool). */
registerSearchProvider({
  group: 'Care',
  order: 28,
  prepare: async () => {
    await Promise.all([medicationStore.load(), appointmentStore.load(), goalStore.load(), checkInStore.load()])
  },
  search: (q) => [
    ...medicationStore
      .getState()
      .items.filter((m) => matchesQuery(q, m.name, m.dosage, m.instructions))
      .map((m) =>
        result(
          'medication',
          m.id,
          'Care',
          m.name,
          [m.dosage, describeSchedule(scheduleOf(m))].filter(Boolean).join(' · '),
          m.modified,
        ),
      ),
    ...appointmentStore
      .getState()
      .items.filter((a) => matchesQuery(q, a.title, a.location, a.notes))
      .map((a) =>
        result(
          'appointment',
          a.id,
          'Care',
          a.title,
          `${formatInTimezone(new Date(a.startsAt), careTimezone())}${a.cancelled ? ' · cancelled' : ''}`,
          a.startsAt,
        ),
      ),
    ...goalStore
      .getState()
      .items.filter((g) => matchesQuery(q, g.name, g.category, g.unitLabel))
      .map((g) =>
        result(
          'goal',
          g.id,
          'Care',
          g.name,
          `Daily goal${g.category ? ` · ${g.category}` : ''}${g.isActive ? '' : ' · archived'}`,
          g.modified,
        ),
      ),
    ...checkInStore
      .getState()
      .items.filter((c) => c.note && matchesQuery(q, c.note, c.day))
      .map((c) =>
        result(
          'checkin',
          c.id,
          'Care',
          `Check-in, ${c.day}`,
          `Mood ${c.mood}/5 · ${snippetAround(c.note, q, 60)}`,
          c.modified,
        ),
      ),
  ],
})
