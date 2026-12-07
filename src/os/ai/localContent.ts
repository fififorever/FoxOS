import { addDays, daysBetween, fromDateString, toDateString } from '../../lib/dates'
import type { RecordRef } from '../personal/links'
import type { Idea, Memory, Project, ProjectStatus } from '../personal/models'
import type { ActivityEvent, RecapFacts } from '../personal/stats'

export type LocalAnswer = { text: string; refs: RecordRef[]; recap?: RecapFacts }
export type LocalRange = { from: string; to: string }
export type LocalSearchHit = { title: string; excerpt: string; ref: RecordRef }
export type LocalContentData = {
  today: string
  projects: (Project & { lastActivity: number })[]
  ideas: Idea[]
  memories: Memory[]
  activity: ActivityEvent[]
  weeklyRecap: (end: string) => RecapFacts
  search: (query: string, groups?: string[]) => LocalSearchHit[]
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
const STATUSES: ProjectStatus[] = ['active', 'paused', 'planning', 'completed', 'abandoned', 'archived', 'idea']
const OPEN_STATUSES: ProjectStatus[] = ['idea', 'planning', 'active', 'paused']
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const text = (value: string) => value.replace(/\s+/g, ' ').trim()
const excerpt = (value: string, limit = 180) => text(value.length > limit ? `${value.slice(0, limit)}…` : value)
const dates = (r: LocalRange) => `${r.from} to ${r.to}`
const uniqueRefs = (refs: RecordRef[]) =>
  refs.filter((ref, i) => refs.findIndex((r) => r.kind === ref.kind && r.id === ref.id) === i)

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && toDateString(fromDateString(value)) === value
}

/** Calendar ranges use local midnights, including across daylight-saving changes. */
export function localDateRange(question: string, today: string): LocalRange | null {
  const q = question.toLowerCase()
  const explicit = q.match(/\b\d{4}-\d{2}-\d{2}\b/g)
  if (explicit) {
    if (explicit.length > 2 || explicit.some((d) => !validDate(d))) return null
    const [from, to = from] = explicit
    return from <= to ? { from, to } : null
  }
  if (/\byesterday\b/.test(q)) return { from: addDays(today, -1), to: addDays(today, -1) }
  if (/\btoday\b/.test(q)) return { from: today, to: today }
  const lastDays = q.match(/\b(?:last|past)\s+(\d+)\s+(days?|weeks?)\b/)
  if (lastDays) {
    const days = Number(lastDays[1]) * (lastDays[2].startsWith('week') ? 7 : 1)
    if (days < 1 || days > 3660) return null
    return { from: addDays(today, 1 - days), to: today }
  }
  if (/\b(?:last|this) week\b/.test(q)) {
    const monday = addDays(today, -((fromDateString(today).getDay() + 6) % 7))
    return /\blast week\b/.test(q)
      ? { from: addDays(monday, -7), to: addDays(monday, -1) }
      : { from: monday, to: today }
  }
  const current = fromDateString(today)
  if (/\b(?:last|this) month\b/.test(q)) {
    const first = new Date(current.getFullYear(), current.getMonth(), 1)
    return /\blast month\b/.test(q)
      ? {
          from: toDateString(new Date(current.getFullYear(), current.getMonth() - 1, 1)),
          to: addDays(toDateString(first), -1),
        }
      : { from: toDateString(first), to: today }
  }
  const month = q.match(new RegExp(`\\b(${MONTHS.join('|')})(?:\\s+(\\d{4}))?\\b`))
  if (month) {
    const index = MONTHS.indexOf(month[1])
    const year = month[2] ? Number(month[2]) : current.getFullYear() - (index > current.getMonth() ? 1 : 0)
    if (year < 1000 || year > 9999) return null
    return { from: toDateString(new Date(year, index, 1)), to: toDateString(new Date(year, index + 1, 0)) }
  }
  const year = q.match(/\b(?:in|during|for)\s+(\d{4})\b/)
  if (year && Number(year[1]) >= 1000) return { from: `${year[1]}-01-01`, to: `${year[1]}-12-31` }
  return null
}

function recapCreated(facts: RecapFacts): string[] {
  const entries: [number, string, string?][] = [
    [facts.created.journal, 'journal entry', 'journal entries'],
    [facts.created.ideas, 'idea'],
    [facts.created.memories, 'memory', 'memories'],
    [facts.created.notes, 'note'],
    [facts.created.projects, 'new project'],
    [facts.created.devNotes, 'developer note'],
  ]
  return entries.filter(([n]) => n > 0).map(([n, one, many]) => plural(n, one, many))
}

export function recapAnswer(facts: RecapFacts): LocalAnswer {
  const created = recapCreated(facts)
  const lines = ['### Your week', dates(facts), '']
  lines.push(
    created.length ? `**You created:** ${created.join(', ')}.` : 'Nothing new was created in FoxOS this week.',
    '',
  )
  if (facts.tasksCompleted) lines.push(`**Tasks completed:** ${facts.tasksCompleted}`, '')
  if (facts.journalDays) lines.push(`**Journal:** you wrote on ${plural(facts.journalDays, 'day')}.`, '')
  if (facts.busyProjects.length)
    lines.push(
      '**Projects with activity:**',
      ...facts.busyProjects
        .slice(0, 5)
        .map((p) => `- **${text(p.name)}** (${p.status}, ${plural(p.events, 'recorded event')})`),
      '',
    )
  if (facts.untouchedProject)
    lines.push(
      `**A quiet project:** ${text(facts.untouchedProject.name)} (${plural(facts.untouchedProject.days, 'day')} since its last recorded activity).`,
      '',
    )
  if (facts.memoryThisWeek) lines.push(`**A memory from this week:** ${text(facts.memoryThisWeek.title)}`)
  return { text: lines.join('\n'), refs: recapRefs(facts), recap: facts }
}

export function recapRefs(facts: RecapFacts): RecordRef[] {
  return uniqueRefs([
    ...facts.busyProjects.slice(0, 5).map((p): RecordRef => ({ kind: 'project', id: p.id })),
    ...(facts.untouchedProject ? [{ kind: 'project' as const, id: facts.untouchedProject.id }] : []),
    ...(facts.memoryThisWeek ? [{ kind: 'memory' as const, id: facts.memoryThisWeek.id }] : []),
  ])
}

/** A short prose recap assembled only from recorded facts; no model or network needed. */
export function recapNarrative(facts: RecapFacts): string {
  const created = recapCreated(facts)
  const lines = [
    `From ${facts.from} to ${facts.to}, ${created.length ? `you added ${created.join(', ')}` : 'no new items were recorded in FoxOS'}.`,
  ]
  if (facts.journalDays) lines.push(`You wrote in your journal on ${plural(facts.journalDays, 'day')}.`)
  if (facts.tasksCompleted) lines.push(`You completed ${plural(facts.tasksCompleted, 'project task')}.`)
  if (facts.busyProjects.length)
    lines.push(
      `Projects with recorded activity included ${facts.busyProjects
        .slice(0, 3)
        .map((p) => `**${text(p.name)}**`)
        .join(', ')}.`,
    )
  if (facts.memoryThisWeek) lines.push(`A memory dated this week: **${text(facts.memoryThisWeek.title)}**.`)
  return lines.join(' ')
}

const STOPWORDS = new Set(
  'a an the i me my we our you your can could would please what when where which how about have has had did do does is are was were and or for to of in on at with that this from all any only notes note journal entries entry memories memory ideas idea projects project there been last recent recently write wrote written writing say said tell know think thought work worked working anything something things find search show look through up list summarize summarise summary give'.split(
    ' ',
  ),
)

export function localSearchTerms(question: string): string {
  const quoted = question.match(/["“]([^"”]+)["”]/)
  if (quoted) return quoted[1].trim()
  return question
    .toLowerCase()
    .replace(/[?!.,:;"“”]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w))
    .join(' ')
}

function searchAnswer(question: string, data: LocalContentData): LocalAnswer {
  const groups = /\bnotes?\b/i.test(question)
    ? ['Notes']
    : /\bjournal\b/i.test(question)
      ? ['Journal']
      : /\bmemor(?:y|ies)\b/i.test(question)
        ? ['Memories']
        : /\bideas?\b/i.test(question)
          ? ['Ideas']
          : undefined
  const query = localSearchTerms(question)
  if (!query && !groups) return helpAnswer()
  const hits = data.search(query, groups).slice(0, 12)
  if (!hits.length)
    return {
      text: `I couldn't find any ${groups?.[0].toLowerCase() ?? 'records'}${query ? ` matching **${text(query)}**` : ''} in FoxOS.`,
      refs: [],
    }
  return {
    text: [
      `${query ? `Records matching **${text(query)}**` : `Recent ${groups![0].toLowerCase()}`} in FoxOS:`,
      '',
      ...hits.map((hit) => `- **${text(hit.title)}**${hit.excerpt ? `: ${excerpt(hit.excerpt)}` : ''}`),
    ].join('\n'),
    refs: uniqueRefs(hits.map((h) => h.ref)),
  }
}

function helpAnswer(): LocalAnswer {
  return {
    text: 'I can make summaries and find records using built-in rules. Try:\n\n- Weekly recap\n- What was I working on last week?\n- What happened in September?\n- Show my active projects\n- Recent ideas\n- Find my notes about a topic\n\nThese answers use your saved FoxOS records.',
    refs: [],
  }
}

function activityAnswer(range: LocalRange, data: LocalContentData): LocalAnswer {
  const start = fromDateString(range.from).getTime()
  const stop = fromDateString(addDays(range.to, 1)).getTime()
  const events = data.activity.filter((e) => e.at >= start && e.at < stop).sort((a, b) => b.at - a.at)
  if (!events.length) return { text: `No activity was recorded in FoxOS from ${dates(range)}.`, refs: [] }
  const shown = events.slice(0, 20)
  return {
    text: [
      `**Activity from ${dates(range)}**`,
      `${plural(events.length, 'recorded event')} across ${plural(new Set(events.map((e) => toDateString(e.at))).size, 'day')}.`,
      '',
      ...shown.map((e) => `- ${toDateString(e.at)}: ${e.action === 'project' ? '' : `${e.action} `}${text(e.title)}`),
      ...(events.length > shown.length ? ['', `Showing the ${shown.length} most recent events.`] : []),
    ].join('\n'),
    refs: uniqueRefs(shown.map((e) => ({ kind: e.kind, id: e.id }))),
  }
}

function projectAnswer(projects: LocalContentData['projects'], data: LocalContentData, quiet = false): LocalAnswer {
  if (!projects.length) return { text: 'No projects match that request in FoxOS.', refs: [] }
  const shown = projects.slice(0, 8)
  return {
    text: [
      quiet ? 'Open projects, quietest first:' : 'Your projects:',
      '',
      ...shown.map((p) => {
        const days = Math.max(0, daysBetween(toDateString(p.lastActivity), data.today))
        const tasks = p.tasks.filter((t) => !t.done)
        return `- **${text(p.name)}** (${p.status}): ${plural(tasks.length, 'open task')}; last activity ${days === 0 ? 'today' : `${plural(days, 'day')} ago`}.${p.epitaph?.reason ? ` Reason recorded: ${excerpt(p.epitaph.reason)}` : ''}${p.epitaph?.lesson ? ` Lesson recorded: ${excerpt(p.epitaph.lesson)}` : ''}`
      }),
      ...(projects.length > shown.length ? ['', `Showing ${shown.length} of ${projects.length} projects.`] : []),
    ].join('\n'),
    refs: shown.map((p) => ({ kind: 'project', id: p.id })),
  }
}

/** Deterministic intent routing. Unsupported questions stay an explicit record search. */
export function buildLocalAnswer(question: string, data: LocalContentData): LocalAnswer {
  const q = question.toLowerCase().replace(/[’‘]/g, "'").trim()
  if (/^(?:hi|hello|hey|help|what can you do)[!?.\s]*$/.test(q)) return helpAnswer()
  if (/^(?:find|search|look (?:up|for)|what have i (?:written|said))\b/.test(q)) return searchAnswer(question, data)
  if (/\bon this day\b/.test(q)) {
    const memories = data.memories
      .filter((m) => m.date.slice(5) === data.today.slice(5) && m.date < data.today)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 12)
    return {
      text: memories.length
        ? ['On this day:', '', ...memories.map((m) => `- **${text(m.title || 'Untitled memory')}** (${m.date})`)].join(
            '\n',
          )
        : "No memories share today's date in earlier years yet.",
      refs: memories.map((m) => ({ kind: 'memory', id: m.id })),
    }
  }
  if (/\b(?:haven't|not) (?:i )?touched\b|\b(?:untouched|quiet|stale) projects\b/.test(q)) {
    return projectAnswer(
      data.projects.filter((p) => OPEN_STATUSES.includes(p.status)).sort((a, b) => a.lastActivity - b.lastActivity),
      data,
      true,
    )
  }
  const range = localDateRange(q, data.today)
  const recap = /\brecap\b|\bweekly summary\b|\bsummary of my week\b|\bsummari[sz]e my week\b/.test(q)
  if (
    !range &&
    /\b\d{4}-\d{2}-\d{2}\b|\b(?:last|past)\s+\d+/.test(q) &&
    (recap || /\b(?:activity|what happened|working on|ideas)\b/.test(q))
  ) {
    return { text: 'Use a valid date range or a period such as last week or last 30 days.', refs: [] }
  }
  if (recap && (!range || daysBetween(range.from, range.to) === 6)) {
    return recapAnswer(data.weeklyRecap(range?.to ?? data.today))
  }
  if (
    recap ||
    /\b(?:activity|what happened|what was i working on|what (?:did i do|have i done)|what have i been working on)\b/.test(
      q,
    )
  ) {
    return activityAnswer(range ?? { from: addDays(data.today, -6), to: data.today }, data)
  }
  if (/\bideas\b/.test(q) && /\b(?:recent|latest|new|last|past)\b/.test(q)) {
    const period = range ?? { from: addDays(data.today, -13), to: data.today }
    const query = q.match(/\babout\s+(.+?)[?.!]*$/)?.[1] ?? ''
    const ideas = data.ideas
      .filter(
        (i) =>
          toDateString(i.created) >= period.from &&
          toDateString(i.created) <= period.to &&
          (!query || `${i.title} ${i.body} ${i.tags.join(' ')}`.toLowerCase().includes(query)),
      )
      .sort((a, b) => b.created - a.created)
      .slice(0, 10)
    return {
      text: ideas.length
        ? [
            `**Ideas from ${dates(period)}**`,
            '',
            ...ideas.map(
              (i) =>
                `- **${text(i.title || i.body.split('\n')[0].slice(0, 80) || 'Untitled idea')}** (${toDateString(i.created)}): ${excerpt(i.body)}`,
            ),
          ].join('\n')
        : `No matching ideas were created from ${dates(period)}.`,
      refs: ideas.map((i) => ({ kind: 'idea', id: i.id })),
    }
  }
  if (/\bprojects\b|\bgraveyard\b/.test(q)) {
    const status =
      STATUSES.find((s) => new RegExp(`\\b${s}\\b`).test(q)) ?? (/\bgraveyard\b/.test(q) ? 'abandoned' : undefined)
    const query = localSearchTerms(q)
      .split(' ')
      .filter((w) => !STATUSES.includes(w as ProjectStatus) && !['list', 'open', 'graveyard', 'status'].includes(w))
      .join(' ')
    return projectAnswer(
      data.projects
        .filter(
          (p) =>
            (!status || p.status === status) &&
            (!/\bopen\b/.test(q) || OPEN_STATUSES.includes(p.status)) &&
            (!query || `${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(query)),
        )
        .sort((a, b) => b.lastActivity - a.lastActivity),
      data,
    )
  }
  if (/\b(?:project|tasks|summary|summari[sz]e)\b/.test(q)) {
    const normalized = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    const matches = data.projects.filter((p) => ` ${normalized(q)} `.includes(` ${normalized(p.name)} `))
    if (matches.length === 1) {
      const p = matches[0]
      const open = p.tasks.filter((t) => !t.done)
      return {
        text: [
          `### ${text(p.name)}`,
          `Status: **${p.status}**. Last recorded activity: ${toDateString(p.lastActivity)}.`,
          '',
          ...(p.description ? [excerpt(p.description, 600), ''] : []),
          `${plural(open.length, 'open task')}; ${plural(p.tasks.filter((t) => t.done).length, 'completed task')}.`,
          ...open.slice(0, 10).map((t) => `- ${text(t.text)}`),
          ...(p.epitaph
            ? ['', `**Recorded reason:** ${text(p.epitaph.reason)}`, `**Recorded lesson:** ${text(p.epitaph.lesson)}`]
            : []),
        ].join('\n'),
        refs: [{ kind: 'project', id: p.id }],
      }
    }
  }
  return searchAnswer(question, data)
}
