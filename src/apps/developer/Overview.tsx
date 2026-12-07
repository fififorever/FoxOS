import { RefreshCw } from 'lucide-react'
import { LoadingFeedback, LoadingCards, UpdatedFeedback } from './Feedback'
import { useEffect, useRef, useState } from 'react'
import type { GitRepo } from '@shared/git'
import { fetchRepos, projectForRepo } from './gitea'
import { explore, errorText, useSaved } from './foxops'
import { launchApp } from '@/os/launch'
import { useRecords } from '@/os/personal/recordStore'
import { projectStore } from '@/os/personal/stores'

type Environment = { id: string; repo: string; name: string; url: string; command: string; notes: string }
type Status = { id: number; context: string; status: string; description: string; target_url: string }
type Release = { id: number; name: string; tag_name: string; published_at: string; draft: boolean; prerelease: boolean }
type Issue = { number: number; title: string; pull_request?: unknown }

export function Overview({
  repo,
  branch,
  onRepo,
  navigate,
}: {
  repo: string
  branch: string
  onRepo: (value: string) => void
  navigate: (section: 'git' | 'dependencies' | 'docs' | 'connection') => void
}) {
  useRecords(projectStore)
  const [repos, setRepos] = useState<GitRepo[]>([])
  const [error, setError] = useState('')
  const [repoError, setRepoError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [reposLoading, setReposLoading] = useState(true)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState(0)
  const detailContext = useRef('')
  const [statuses, setStatuses] = useState<Status[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [releases, setReleases] = useState<Release[]>([])
  const [environments, setEnvironments] = useSaved<Environment[]>('environments', [])
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    setReposLoading(true)
    setRepoError('')
    setError('')
    setUpdatedAt(0)
    void fetchRepos(refresh > 0)
      .then((r) => {
        if (active) {
          setRepos(r)
          setUpdatedAt(Date.now())
        }
      })
      .catch((e) => {
        if (active) setRepoError(errorText(e))
      })
      .finally(() => {
        if (active) setReposLoading(false)
      })
    return () => {
      active = false
    }
  }, [refresh])
  useEffect(() => {
    let active = true
    const context = repo + '/' + branch
    // Preserve visible data during refresh, but never show another repository's details.
    if (detailContext.current !== context) {
      setStatuses([])
      setIssues([])
      setReleases([])
      detailContext.current = context
    }
    setDetailError('')
    setDetailsLoading(!!repo && !!branch)
    if (!repo || !branch) return
    void Promise.allSettled([
      explore<Status[]>(repo, 'statuses', { ref: branch }),
      explore<Issue[]>(repo, 'issues'),
      explore<Release[]>(repo, 'releases'),
    ]).then(([s, i, r]) => {
      if (!active) return
      if (s.status === 'fulfilled') setStatuses(s.value)
      if (i.status === 'fulfilled') setIssues(i.value.filter((v) => !v.pull_request))
      if (r.status === 'fulfilled') setReleases(r.value)
      const errors = [s, i, r].flatMap((result, index) =>
        result.status === 'rejected'
          ? [`${['Branch checks', 'Issues', 'Releases'][index]}: ${errorText(result.reason)}`]
          : [],
      )
      setDetailError(errors.join('; '))
      setDetailsLoading(false)
      setUpdatedAt(Date.now())
    })
    return () => {
      active = false
    }
  }, [repo, branch, refresh])
  const loading = reposLoading || detailsLoading
  const failure = [repoError, detailError].filter(Boolean).join('; ')
  const selected = repos.find((r) => r.fullName === repo)
  const project = selected && projectForRepo(selected.url, selected.name)
  const latestStatuses = [...new Map([...statuses].reverse().map((s) => [s.context, s])).values()]
  const safeOpen = (url: string) => {
    try {
      if (['https:', 'http:'].includes(new URL(url).protocol)) window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      setError('Enter an absolute HTTP or HTTPS URL.')
    }
  }
  return (
    <div className="foxops">
      <h2>Overview</h2>
      <p>Repository activity, branch checks, releases, issues, projects and development environments in one place.</p>
      <div className="ops-row">
        <span>
          {reposLoading && !repos.length ? (
            'Fetching repository totals...'
          ) : (
            <>
              {repos.length} repositories · {repos.filter((r) => !r.archived).length} active
            </>
          )}
        </span>
        <button
          className="inline-flex items-center gap-2"
          disabled={loading}
          onClick={() => {
            setReposLoading(true)
            setUpdatedAt(0)
            setRefresh((n) => n + 1)
          }}
        >
          <RefreshCw size={14} className={loading ? 'ops-spinner' : ''} aria-hidden="true" />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
        <button onClick={() => navigate('connection')}>Connections</button>
      </div>
      {!loading && !failure && updatedAt > 0 && <UpdatedFeedback at={updatedAt} />}
      {failure && (
        <div role="alert" className="ops-error">
          Refresh failed: {failure} Use Refresh to try again.
        </div>
      )}
      {error && (
        <div role="alert" className="ops-error">
          {error}
        </div>
      )}
      {loading && (
        <LoadingFeedback
          label={
            reposLoading
              ? repos.length
                ? 'Refreshing repositories and activity...'
                : 'Loading repositories and activity...'
              : 'Refreshing branch checks, issues and releases...'
          }
        />
      )}
      {reposLoading && repos.length === 0 && <LoadingCards />}
      <div className="ops-grid" aria-busy={reposLoading}>
        {repos.map((r) => (
          <button
            key={r.fullName}
            className="ops-card text-left"
            onClick={() => onRepo(r.fullName)}
            style={{ outline: repo === r.fullName ? '1px solid var(--color-accent)' : undefined }}
          >
            <strong>{r.fullName}</strong>
            <p>{r.description || r.language || 'Repository'}</p>
            <div>
              Default branch: {r.defaultBranch}
              {r.archived ? ' · Archived' : ''}
            </div>
            <div>
              {r.myCommits} commits by you ·{' '}
              {r.lastPushAt ? new Date(r.lastPushAt).toLocaleDateString() : 'No push recorded'}
            </div>
            <div>
              {r.openIssues ?? 'Unknown'} open issues / PRs ? {environments.filter((e) => e.repo === r.fullName).length}{' '}
              environments
            </div>
          </button>
        ))}
      </div>
      {!reposLoading && !repoError && !repos.length && <p>Connect your own Gitea account to see your repositories.</p>}
      {repo && (
        <>
          <h3>
            {repo} / {branch}
          </h3>
          <div className="ops-row">
            <button onClick={() => navigate('git')}>Git</button>
            <button onClick={() => navigate('dependencies')}>Dependencies</button>
            <button onClick={() => navigate('docs')}>Documentation</button>
            {project && (
              <button onClick={() => launchApp('projects', { id: project.id })}>Project: {project.name}</button>
            )}
          </div>
          {detailsLoading && <LoadingFeedback label="Loading selected repository details..." compact />}
          <div className="ops-grid">
            <section className="ops-card">
              <h3>Branch checks & deployment reports</h3>
              {latestStatuses.map((s) => (
                <div className="ops-row" key={s.id}>
                  <strong>
                    {s.context}: {s.status}
                  </strong>
                  <span>{s.description}</span>
                  {s.target_url && <button onClick={() => safeOpen(s.target_url)}>Details</button>}
                </div>
              ))}
              {!detailsLoading && !detailError && !latestStatuses.length && (
                <p>No commit statuses reported for this branch.</p>
              )}
            </section>
            <section className="ops-card">
              <h3>
                Open issues ({issues.length}
                {issues.length === 50 ? '+' : ''})
              </h3>
              {issues.slice(0, 8).map((i) => (
                <div key={i.number}>
                  #{i.number} {i.title}
                </div>
              ))}
              {!detailsLoading && !detailError && !issues.length && <p>No open issues reported.</p>}
            </section>
            <section className="ops-card">
              <h3>Releases</h3>
              {releases.slice(0, 5).map((r) => (
                <div key={r.id}>
                  {r.name || r.tag_name} ·{' '}
                  {r.draft
                    ? 'Draft'
                    : r.prerelease
                      ? 'Prerelease'
                      : r.published_at
                        ? new Date(r.published_at).toLocaleDateString()
                        : 'Unpublished'}
                </div>
              ))}
              {!detailsLoading && !detailError && !releases.length && <p>No releases reported.</p>}
            </section>
          </div>
          <h3>Development environments</h3>
          <p>Save launch URLs and local startup commands. Deployment reports above come from Gitea commit statuses.</p>
          <button
            onClick={() =>
              setEnvironments([
                ...environments,
                { id: crypto.randomUUID(), repo, name: 'Development', url: '', command: '', notes: '' },
              ])
            }
          >
            Add environment
          </button>
          {environments
            .filter((e) => e.repo === repo)
            .map((env) => (
              <section key={env.id} className="ops-card my-3">
                <div className="ops-grid">
                  {(['name', 'url', 'command', 'notes'] as const).map((key) => (
                    <label key={key}>
                      {key}
                      <input
                        value={env[key]}
                        onChange={(e) =>
                          setEnvironments(
                            environments.map((v) => (v.id === env.id ? { ...v, [key]: e.target.value } : v)),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
                <div className="ops-row">
                  <button disabled={!env.url} onClick={() => safeOpen(env.url)}>
                    Open environment
                  </button>
                  <button onClick={() => setEnvironments(environments.filter((v) => v.id !== env.id))}>Remove</button>
                </div>
              </section>
            ))}
        </>
      )}
    </div>
  )
}
