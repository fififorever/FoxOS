export type GitStatus = {
  /** True when the signed-in user has a working Gitea connection. */
  available: boolean
  connected?: boolean
  canConfigure?: boolean
  /** Gitea host every Git feature talks to (e.g. git.example.com). */
  host: string
  username: string | null
  profileUrl: string | null
  /** Year the Gitea account was created, so Wrapped can offer every year since. */
  since: number | null
  error?: string
}

/** One push to Gitea, counting only commits written by the account's own email addresses. */
export type GitPush = {
  at: number
  repo: string
  repoUrl: string
  language: string
  commits: number
}

/** A repository the account can see, with the account's own commit totals from its push history. */
export type GitRepo = {
  fullName: string
  owner: string
  name: string
  description: string
  url: string
  language: string
  openIssues?: number
  defaultBranch: string
  private: boolean
  archived: boolean
  updatedAt: number
  myCommits: number
  myCommitsThisYear: number
  lastPushAt: number | null
}

export type GitCommit = {
  sha: string
  message: string
  authorName: string
  at: number
  url: string
  /** Written by the account whose token the server uses. */
  mine: boolean
}
