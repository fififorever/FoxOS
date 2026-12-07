import { requireApp } from './appAccess.ts'
import { Router, type Response } from 'express'
import type { GitCommit, GitPush, GitRepo, GitStatus } from '../shared/git.ts'
import { currentUserId, requireAuth } from './auth.ts'
import { AsyncLocalStorage } from 'node:async_hooks'
import * as db from './db.ts'
import { open, seal, secretsConfigured, secretsError } from './secrets.ts'

/** Every Git feature uses only the signed-in FoxOS account's encrypted connection. */
const BASE_URL = (process.env.GITEA_URL ?? '').trim().replace(/\/+$/, '')
const HOST = BASE_URL ? new URL(BASE_URL).host : ''
type Connection = {
  token: string
  revision: string
  account: Promise<Account> | null
  cache: Map<string, { at: number; data: Promise<unknown> }>
  usedAt: number
}
const contexts = new AsyncLocalStorage<Connection>()
const connections = new Map<string, Connection>()
function connection(): Connection {
  const current = contexts.getStore()
  if (!current) throw new Error('Gitea request outside authenticated account context')
  return current
}
const configured = () => !!connection().token

class GiteaError extends Error {
  constructor(readonly status: number) {
    super(
      status === 401 || status === 403
        ? `${HOST} rejected your Gitea token or its permissions. Update your connection in FoxOps.`
        : `Gitea API error (${status}).`,
    )
  }
}

async function gitea<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE_URL}/api/v1${path}`, {
    headers: { Authorization: `token ${connection().token}`, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new GiteaError(response.status)
  return (await response.json()) as T
}

type GiteaUser = { login: string; html_url: string; created: string }
type GiteaRepo = {
  full_name: string
  name: string
  owner: { login: string }
  description: string
  html_url: string
  language: string
  open_issues_count?: number
  default_branch: string
  private: boolean
  archived: boolean
  updated_at: string
}
type GiteaAction = {
  op_type: string
  created: string
  content: string
  repo: { full_name: string; html_url: string } | null
}
type PushContent = { Len?: number; Commits?: { AuthorEmail: string }[] }
type GiteaCommit = {
  sha: string
  html_url: string
  commit: { message: string; author: { name: string; email: string; date: string } }
  author: { login: string } | null
}

type Account = { user: GiteaUser; emails: Set<string> }

/** The token's own account; looked up once, since Gitea derives the identity from the token. */
function loadAccount(): Promise<Account> {
  const ctx = connection()
  ctx.account ??= (async () => {
    const [user, emails] = await Promise.all([
      gitea<GiteaUser>('/user'),
      gitea<{ email: string }[]>('/user/emails').catch((e) => {
        if (e instanceof GiteaError && e.status === 403) return []
        throw e
      }),
    ])
    return { user, emails: new Set(emails.map((e) => e.email.toLowerCase())) }
  })()
  ctx.account.catch(() => (ctx.account = null))
  return ctx.account
}

const CACHE_MS = 2 * 60_000

/** Shares one in-flight or recent Gitea lookup between requests. */
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const cache = connection().cache
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data as Promise<T>
  const data = load()
  cache.set(key, { at: Date.now(), data })
  data.catch(() => cache.delete(key))
  return data
}

const listRepos = () =>
  cached('repos', async () => {
    const all: GiteaRepo[] = []
    for (let page = 1; page <= 20; page++) {
      const repos = await gitea<GiteaRepo[]>(`/user/repos?limit=50&page=${page}`)
      all.push(...repos)
      if (repos.length < 50) break
    }
    return all
  })

/**
 * Every push the account made, newest first. Gitea's push feed lists at most a few commits per push
 * but reports the full count, so pushes that were cut short are scaled by the share of listed commits
 * the account wrote. Commits by others (bots pushing through the account, merged branches) don't count.
 */
const allPushes = () =>
  cached('pushes', async () => {
    const [{ user, emails }, repos] = await Promise.all([loadAccount(), listRepos()])
    const languages = new Map(repos.map((r) => [r.full_name, r.language]))
    const result: GitPush[] = []
    for (let page = 1; page <= 200; page++) {
      const actions = await gitea<GiteaAction[]>(
        `/users/${encodeURIComponent(user.login)}/activities/feeds?only-performed-by=true&limit=50&page=${page}`,
      )
      for (const action of actions) {
        if (action.op_type !== 'commit_repo' || !action.repo) continue
        const content = JSON.parse(action.content || '{}') as PushContent
        const listed = content.Commits ?? []
        const mine = listed.filter((c) => emails.has(c.AuthorEmail.toLowerCase())).length
        const commits = listed.length
          ? Math.round((mine / listed.length) * Math.max(content.Len ?? 0, listed.length))
          : 0
        if (commits > 0)
          result.push({
            at: Date.parse(action.created),
            repo: action.repo.full_name,
            repoUrl: action.repo.html_url,
            language: languages.get(action.repo.full_name) ?? '',
            commits,
          })
      }
      if (actions.length < 50) break
    }
    return result
  })

async function repoSummaries(): Promise<GitRepo[]> {
  const [repos, pushes] = await Promise.all([listRepos(), allPushes()])
  const thisYear = new Date().getFullYear()
  return repos
    .map((r) => {
      const mine = pushes.filter((p) => p.repo === r.full_name)
      return {
        fullName: r.full_name,
        owner: r.owner.login,
        name: r.name,
        description: r.description,
        url: r.html_url,
        language: r.language,
        openIssues: r.open_issues_count,
        defaultBranch: r.default_branch,
        private: r.private,
        archived: r.archived,
        updatedAt: Date.parse(r.updated_at),
        myCommits: mine.reduce((sum, p) => sum + p.commits, 0),
        myCommitsThisYear: mine
          .filter((p) => new Date(p.at).getFullYear() === thisYear)
          .reduce((sum, p) => sum + p.commits, 0),
        lastPushAt: mine[0]?.at ?? null,
      }
    })
    .sort((a, b) => (b.lastPushAt ?? 0) - (a.lastPushAt ?? 0) || b.updatedAt - a.updatedAt)
}

const COMMITS_PER_PAGE = 30

async function repoCommits(fullName: string, page: number): Promise<GitCommit[]> {
  const [{ user, emails }, commits] = await Promise.all([
    loadAccount(),
    gitea<GiteaCommit[]>(
      `/repos/${fullName.split('/').map(encodeURIComponent).join('/')}/commits?limit=${COMMITS_PER_PAGE}&page=${page}&stat=false&verification=false&files=false`,
    ),
  ])
  return commits.map((c) => ({
    sha: c.sha,
    message: c.commit.message.trim(),
    authorName: c.commit.author.name,
    at: Date.parse(c.commit.author.date),
    url: c.html_url,
    mine: c.author?.login === user.login || emails.has(c.commit.author.email.toLowerCase()),
  }))
}

function sendError(res: Response, error: unknown) {
  res.status(502).json({ error: error instanceof GiteaError ? error.message : `${HOST} could not be reached.` })
}

export const gitRouter = Router()
gitRouter.use(requireAuth, requireApp('developer', 'widgets'))

gitRouter.use((req, res, next) => {
  if (BASE_URL || (req.method === 'DELETE' && req.path === '/connection')) return next()
  const error = 'The server administrator must set GITEA_URL to enable Git connections.'
  if (req.path === '/status')
    return void res.json({
      available: false,
      connected: false,
      canConfigure: false,
      host: '',
      username: null,
      profileUrl: null,
      since: null,
      error,
    } satisfies GitStatus)
  res.status(503).json({ error })
})

// Disable HTTP caching as well as isolating in-memory caches by owner and credential revision.
gitRouter.use(async (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  const userId = currentUserId(res)
  if (req.path === '/connection') return next()
  const revision = (await db.getGiteaToken(userId)) ?? ''
  let ctx = connections.get(userId)
  if (!ctx || ctx.revision !== revision) {
    let token = ''
    try {
      token = revision ? open(revision).token || '' : ''
    } catch {
      const error = 'Your Gitea token cannot be decrypted. Reconnect Gitea in FoxOps.'
      if (req.path === '/status')
        return void res.json({
          available: false,
          connected: true,
          canConfigure: secretsConfigured(),
          host: HOST,
          username: null,
          profileUrl: null,
          since: null,
          error,
        })
      return void res.status(503).json({ error })
    }
    ctx = { token, revision, account: null, cache: new Map(), usedAt: Date.now() }
    connections.set(userId, ctx)
  }
  ctx.usedAt = Date.now()
  for (const [id, entry] of connections) if (Date.now() - entry.usedAt > 10 * 60_000) connections.delete(id)
  if (req.path !== '/status' && !ctx.token)
    return void res.status(503).json({ error: 'Connect your Gitea account in FoxOps > Gitea Connection.' })
  contexts.run(ctx, next)
})

gitRouter.put('/connection', async (req, res) => {
  if (!secretsConfigured()) return void res.status(503).json({ error: secretsError() })
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : ''
  if (!token || token.length > 4000 || /\s|[\x00-\x1f\x7f]/.test(token))
    return void res.status(400).json({ error: 'Enter a valid personal access token.' })
  const userId = currentUserId(res)
  const candidate: Connection = { token, revision: '', account: null, cache: new Map(), usedAt: Date.now() }
  await contexts.run(candidate, async () => {
    try {
      // Validate identity before replacing an existing working connection.
      await gitea<GiteaUser>('/user')
      await db.putGiteaToken(userId, seal({ token }))
      connections.delete(userId)
      res.json({ ok: true })
    } catch (error) {
      sendError(res, error)
    }
  })
})
gitRouter.delete('/connection', async (_req, res) => {
  const userId = currentUserId(res)
  await db.deleteGiteaToken(userId)
  connections.delete(userId)
  res.status(204).end()
})

gitRouter.get('/status', async (_req, res) => {
  const status: GitStatus = {
    canConfigure: secretsConfigured(),
    connected: configured(),
    available: false,
    host: HOST,
    username: null,
    profileUrl: null,
    since: null,
  }
  if (!configured())
    return void res.json({ ...status, error: 'Connect your Gitea account in FoxOps > Gitea Connection.' })
  try {
    const { user } = await loadAccount()
    res.json({
      ...status,
      available: true,
      username: user.login,
      profileUrl: user.html_url,
      since: new Date(user.created).getFullYear(),
    })
  } catch (error) {
    res.json({ ...status, error: error instanceof Error ? error.message : `${HOST} could not be reached.` })
  }
})

gitRouter.get('/activity', async (req, res) => {
  const year = Number(req.query.year)
  if (!Number.isInteger(year) || year < 2000 || year > 3000)
    return void res.status(400).json({ error: 'Invalid year.' })
  // A day of slack on each side; the browser trims to the year in its own timezone.
  const start = Date.UTC(year, 0, 1) - 86_400_000
  const end = Date.UTC(year + 1, 0, 1) + 86_400_000
  try {
    res.json((await allPushes()).filter((p) => p.at >= start && p.at < end))
  } catch (error) {
    sendError(res, error)
  }
})

gitRouter.get('/repos', async (req, res) => {
  // "Refresh" in the Developer app skips the cache so a commit pushed a moment ago shows up.
  if (req.query.fresh === '1') connection().cache.clear()
  try {
    res.json(await repoSummaries())
  } catch (error) {
    sendError(res, error)
  }
})

gitRouter.get('/repos/:owner/:name/commits', async (req, res) => {
  const fullName = `${req.params.owner}/${req.params.name}`
  const page = Number(req.query.page ?? 1)
  if (!Number.isInteger(page) || page < 1 || page > 1000) return void res.status(400).json({ error: 'Invalid page.' })
  try {
    // Only repositories the token can list are looked up, so the route can't be pointed elsewhere.
    if (!(await listRepos()).some((r) => r.full_name === fullName))
      return void res.status(404).json({ error: 'Unknown repository.' })
    res.json(await cached(`commits:${fullName}:${page}`, () => repoCommits(fullName, page)))
  } catch (error) {
    // Gitea answers 409 for a repository with no commits yet.
    if (error instanceof GiteaError && error.status === 409) return void res.json([])
    sendError(res, error)
  }
})

// FoxOps uses a deliberately limited Gitea surface; tokens stay on the server.
gitRouter.get('/repos/:owner/:name/explore', async (req, res) => {
  const fullName = req.params.owner + '/' + req.params.name
  try {
    if (!(await listRepos()).some((r) => r.full_name === fullName))
      return void res.status(404).json({ error: 'Unknown repository.' })
    const base = '/repos/' + fullName.split('/').map(encodeURIComponent).join('/')
    const view = String(req.query.view || 'branches')
    const ref = String(req.query.ref || '')
    let path: string
    if (['branches', 'issues', 'pulls', 'releases'].includes(view)) path = base + '/' + view + '?limit=50&state=open'
    else if (view === 'statuses') path = base + '/commits/' + encodeURIComponent(ref) + '/statuses?limit=50'
    else if (view === 'compare')
      path = base + '/compare/' + encodeURIComponent(String(req.query.base || 'main')) + '...' + encodeURIComponent(ref)
    else if (view === 'pull') {
      const id = Number(req.query.id)
      if (!Number.isSafeInteger(id) || id < 1) return void res.status(400).json({ error: 'Invalid pull request.' })
      path = base + '/pulls/' + id
    } else if (view === 'tree') path = base + '/git/trees/' + encodeURIComponent(ref) + '?recursive=true'
    else if (view === 'file') {
      const file = String(req.query.path || '')
      if (!file || file.length > 500 || file.split('/').includes('..'))
        return void res.status(400).json({ error: 'Invalid file path.' })
      const result = await gitea<{ size: number; content: string; encoding: string }>(
        base + '/contents/' + file.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ref),
      )
      if (result.size > 1_000_000 || result.encoding !== 'base64')
        return void res.status(400).json({ error: 'File is too large or is not text.' })
      return void res.json({ content: Buffer.from(result.content, 'base64').toString('utf8') })
    } else return void res.status(400).json({ error: 'Unsupported repository view.' })
    res.json(await gitea(path))
  } catch (error) {
    sendError(res, error)
  }
})

async function ownedRepo(owner: string, name: string) {
  const fullName = owner + '/' + name
  return (await listRepos()).some((r) => r.full_name === fullName)
    ? '/repos/' + [owner, name].map(encodeURIComponent).join('/')
    : null
}
gitRouter.get('/repos/:owner/:name/diff', async (req, res) => {
  try {
    const base = await ownedRepo(String(req.params.owner), String(req.params.name))
    if (!base) return void res.status(404).json({ error: 'Unknown repository.' })
    let path: string
    if (req.query.pull) {
      const n = Number(req.query.pull)
      if (!Number.isSafeInteger(n) || n < 1) return void res.status(400).json({ error: 'Invalid pull request.' })
      path = base + '/pulls/' + n + '.diff'
    } else
      path =
        base +
        '/compare/' +
        encodeURIComponent(String(req.query.base || '')) +
        '...' +
        encodeURIComponent(String(req.query.head || '')) +
        '.diff'
    const response = await fetch(BASE_URL + '/api/v1' + path, {
      headers: { Authorization: 'token ' + connection().token },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new GiteaError(response.status)
    const reader = response.body!.getReader()
    let diff = ''
    let size = 0
    const decoder = new TextDecoder()
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.length
      if (size > 2_000_000) {
        await reader.cancel()
        diff += '\n[Diff truncated at 2 MB]'
        break
      }
      diff += decoder.decode(chunk.value, { stream: true })
    }
    res.json({ diff })
  } catch (error) {
    sendError(res, error)
  }
})
for (const action of ['branch', 'review'] as const)
  gitRouter.post('/repos/:owner/:name/' + action, requireApp('developer'), async (req, res) => {
    try {
      const base = await ownedRepo(String(req.params.owner), String(req.params.name))
      if (!base) return void res.status(404).json({ error: 'Unknown repository.' })
      let path: string
      let body: unknown
      if (action === 'branch') {
        const { old_branch_name, new_branch_name } = req.body
        if ([old_branch_name, new_branch_name].some((v) => typeof v !== 'string' || !v.trim() || v.length > 250))
          return void res.status(400).json({ error: 'Invalid branch name.' })
        path = base + '/branches'
        body = { old_branch_name, new_branch_name }
      } else {
        const { number, event, body: comment } = req.body
        if (
          !Number.isSafeInteger(number) ||
          number < 1 ||
          !['COMMENT', 'APPROVED', 'REQUEST_CHANGES'].includes(event) ||
          typeof comment !== 'string' ||
          comment.length > 20000
        )
          return void res.status(400).json({ error: 'Invalid review.' })
        path = base + '/pulls/' + number + '/reviews'
        body = { event, body: comment }
      }
      const response = await fetch(BASE_URL + '/api/v1' + path, {
        method: 'POST',
        headers: { Authorization: 'token ' + connection().token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw new GiteaError(response.status)
      connection().cache.clear()
      res.json({ ok: true })
    } catch (error) {
      sendError(res, error)
    }
  })
