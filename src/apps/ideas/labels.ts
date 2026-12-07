import type { IdeaStatus } from '@/os/personal/models'

export const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  inbox: 'Inbox',
  interesting: 'Interesting',
  planning: 'Planning',
  building: 'Building',
  completed: 'Completed',
  abandoned: 'Abandoned',
}

export const IDEA_STATUS_COLORS: Record<IdeaStatus, string> = {
  inbox: 'bg-hover text-muted',
  interesting: 'bg-amber-400/15 text-amber-400',
  planning: 'bg-sky-400/15 text-sky-400',
  building: 'bg-accent/15 text-accent',
  completed: 'bg-emerald-400/15 text-emerald-400',
  abandoned: 'bg-stone-400/15 text-stone-400',
}
