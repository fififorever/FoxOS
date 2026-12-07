import type { GitPush } from '@shared/git'
import type { DevActivity } from '@/os/personal/models'
import { devActivityStore, projectStore } from '@/os/personal/stores'
import { toDateString } from '@/lib/dates'
import { apiRequest } from '@/os/api'
import { getGitStatus, projectForRepo } from './gitea'

/** One day of development activity, whatever the source. */
export type DevActivityRecord = {
  date: string
  projectId: string | null
  language: string
  commits: number
  source: string
  /** Git repository the activity happened in, when the source knows it. */
  repo?: string
}

/**
 * Where Developer Wrapped gets its numbers: entries logged by hand, plus commits pushed to Gitea.
 */
export interface DevActivitySource {
  id: string
  name: string
  available: boolean
  activity(year: number): Promise<DevActivityRecord[]>
  /** Years this source has data for, beyond what is stored in FoxOS. */
  years?(): Promise<number[]>
}

export const manualSource: DevActivitySource = {
  id: 'manual',
  name: 'Logged in FoxOS',
  available: true,
  async activity(year) {
    await devActivityStore.load()
    return devActivityStore
      .getState()
      .items.filter((a: DevActivity) => a.date.startsWith(`${year}-`))
      .map((a) => ({
        date: a.date,
        projectId: a.projectId,
        language: a.language,
        commits: a.commits,
        source: 'manual',
      }))
  },
}

export const giteaSource: DevActivitySource = {
  id: 'gitea',
  name: 'Gitea',
  available: true,
  async activity(year) {
    if (!(await getGitStatus())?.available) return []
    const [pushes] = await Promise.all([apiRequest<GitPush[]>(`/git/activity?year=${year}`), projectStore.load()])
    const days = new Map<string, DevActivityRecord>()
    for (const push of pushes) {
      const date = toDateString(new Date(push.at))
      if (!date.startsWith(`${year}-`)) continue
      const key = `${date}|${push.repo}`
      const day = days.get(key)
      if (day) day.commits += push.commits
      else
        days.set(key, {
          date,
          projectId: projectForRepo(push.repoUrl)?.id ?? null,
          language: push.language,
          commits: push.commits,
          source: 'gitea',
          repo: push.repo,
        })
    }
    return [...days.values()]
  },
  async years() {
    const status = await getGitStatus()
    if (!status?.available || status.since === null) return []
    const now = new Date().getFullYear()
    return Array.from({ length: now - status.since + 1 }, (_, i) => now - i)
  },
}

export const ACTIVITY_SOURCES: DevActivitySource[] = [manualSource, giteaSource]
