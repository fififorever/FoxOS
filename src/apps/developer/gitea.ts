import { create } from 'zustand'
import { useAccount } from '@/os/auth'
import { useEffect, useState } from 'react'
import type { GitCommit, GitRepo, GitStatus } from '@shared/git'
import type { Project } from '@/os/personal/models'
import { projectStore } from '@/os/personal/stores'
import { uid } from '@/lib/id'
import { apiRequest } from '@/os/api'
import { storage } from '@/os/storage'

export const useGitConnection = create<{ version: number }>(() => ({ version: 0 }))
let gitStatus: { owner: string; at: number; data: Promise<GitStatus | null> } | null = null
let repos: { owner: string; at: number; data: Promise<GitRepo[]> } | null = null
const owner = () => useAccount.getState().user?.id ?? 'local'
export function invalidateGitConnection() {
  gitStatus = null
  repos = null
  useGitConnection.setState((s) => ({ version: s.version + 1 }))
}
useAccount.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) invalidateGitConnection()
})

/** Connection status for the signed-in user. Never cache across account changes. */
export function getGitStatus(fresh = false): Promise<GitStatus | null> {
  if (storage().backend !== 'mariadb') return Promise.resolve(null)
  const id = owner()
  if (!fresh && gitStatus?.owner === id && Date.now() - gitStatus.at < 30000) return gitStatus.data
  const data = apiRequest<GitStatus>('/git/status').catch(() => null)
  gitStatus = { owner: id, at: Date.now(), data }
  return data
}

/** Both client and server repository caches are scoped to the signed-in user. */
export function fetchRepos(fresh = false): Promise<GitRepo[]> {
  const id = owner()
  if (!fresh && repos?.owner === id && Date.now() - repos.at < 60000) return repos.data
  const data = apiRequest<GitRepo[]>(`/git/repos${fresh ? '?fresh=1' : ''}`)
  repos = { owner: id, at: Date.now(), data }
  data.catch(() => {
    if (repos?.data === data) repos = null
  })
  return data
}

export const fetchCommits = (fullName: string, page = 1) =>
  apiRequest<GitCommit[]>(`/git/repos/${fullName.split('/').map(encodeURIComponent).join('/')}/commits?page=${page}`)

const normalizeUrl = (url: string) =>
  url
    .trim()
    .toLowerCase()
    .replace(/\.git$/, '')
    .replace(/\/+$/, '')
const normalizeName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

/** A repo is the project's when one of the project's links points at it. */
export function repoLinkedTo(project: Project, repoUrl: string): boolean {
  const target = normalizeUrl(repoUrl)
  return project.links.some((l) => normalizeUrl(l.url) === target)
}

/**
 * The FoxOS project a repo belongs to: one that links to it, or failing that one with the same
 * name (so a "FoxOS" project picks up fifi/FoxOS without any setup).
 */
export function projectForRepo(repoUrl: string, repoName = repoUrl.split('/').pop() ?? ''): Project | null {
  const projects = projectStore.getState().items
  return (
    projects.find((p) => repoLinkedTo(p, repoUrl)) ??
    projects.find((p) => normalizeName(p.name) === normalizeName(repoName)) ??
    null
  )
}

/** Repos belonging to a project, by the same rules as projectForRepo. */
export function reposForProject(project: Project, repos: GitRepo[]): GitRepo[] {
  return repos.filter((r) => projectForRepo(r.url, r.name)?.id === project.id)
}

/** Gitea repos that belong to a project; empty while loading or when Gitea isn't connected. */
export function useProjectRepos(project: Project): GitRepo[] {
  const [all, setAll] = useState<GitRepo[]>([])
  const version = useGitConnection((s) => s.version)
  useEffect(() => {
    let cancelled = false
    setAll([])
    void getGitStatus().then(
      (status) =>
        status?.available &&
        fetchRepos().then(
          (list) => !cancelled && setAll(list),
          () => undefined,
        ),
    )
    return () => {
      cancelled = true
    }
  }, [version])
  return reposForProject(project, all)
}

export function createProjectForRepo(repo: GitRepo): Project {
  return projectStore.create({
    name: repo.name,
    description: repo.description,
    status: repo.archived ? 'archived' : 'active',
    links: [{ id: uid(), title: `${repo.fullName} on Gitea`, url: repo.url }],
  })
}

/** First line of a commit message. */
export const commitTitle = (commit: GitCommit) => commit.message.split('\n')[0]
