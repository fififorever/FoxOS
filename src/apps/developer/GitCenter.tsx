import { LoadingFeedback, LoadingCards } from './Feedback'
import { useEffect, useRef, useState } from 'react'
import type { GitRepo } from '@shared/git'
import { fetchRepos } from './gitea'
import { explore, errorText } from './foxops'
import { apiRequest } from '@/os/api'
import { dialogs } from '@/os/ui/dialogs'
import { CommitList } from './CommitList'

type Branch = { name: string; commit: { id: string } }
type Issue = {
  number: number
  title: string
  body: string
  state: string
  user: { login: string }
  pull_request?: unknown
  head?: { ref: string }
  base?: { ref: string }
}
type Comparison = { total_commits?: number; commits?: { sha: string; commit: { message: string } }[] }

export function GitCenter({ repo, onRepo }: { repo: string; onRepo: (value: string) => void }) {
  const [reposLoading, setReposLoading] = useState(true)
  const [repos, setRepos] = useState<GitRepo[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [pulls, setPulls] = useState<Issue[]>([])
  const [base, setBase] = useState('')
  const [head, setHead] = useState('')
  const [comparison, setComparison] = useState<Comparison | null>(null)
  const [diff, setDiff] = useState('')
  const [selected, setSelected] = useState<Issue | null>(null)
  const [error, setError] = useState('')
  const [operation, setOperation] = useState('Loading branches, issues and pull requests...')
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)
  useEffect(() => {
    let active = true
    void fetchRepos()
      .then((list) => {
        if (active) setRepos(list)
      })
      .catch((e) => {
        if (active) setError(errorText(e))
      })
      .finally(() => {
        if (active) setReposLoading(false)
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    const version = ++generation.current
    setError('')
    setDiff('')
    setSelected(null)
    setComparison(null)
    setBranches([])
    setIssues([])
    setPulls([])
    if (!repo) {
      setBusy(false)
      return
    }
    setBusy(true)
    setOperation('Loading branches, issues and pull requests...')
    void Promise.all([
      explore<Branch[]>(repo, 'branches'),
      explore<Issue[]>(repo, 'issues'),
      explore<Issue[]>(repo, 'pulls'),
    ])
      .then(([b, i, p]) => {
        if (version !== generation.current) return
        setBranches(b)
        setIssues(i.filter((row) => !row.pull_request))
        setPulls(p)
        const branch = repos.find((r) => r.fullName === repo)?.defaultBranch || b[0]?.name || ''
        setBase(branch)
        setHead(branch)
      })
      .catch((e) => {
        if (version === generation.current) setError(errorText(e))
      })
      .finally(() => {
        if (version === generation.current) setBusy(false)
      })
    return () => {
      generation.current++
    }
  }, [repo, repos])
  const action = async (label: string, fn: () => Promise<void>) => {
    setOperation(label)
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const review = async (event: string) => {
    if (!selected) return
    const body = await dialogs.prompt(`Review #${selected.number}`, {
      multiline: true,
      message: event === 'APPROVED' ? 'Submit approval with an optional review comment.' : 'Describe your review.',
      confirmLabel: 'Submit review',
    })
    if (body === null || (event !== 'APPROVED' && !body.trim())) return
    await apiRequest(`/git/repos/${repo.split('/').map(encodeURIComponent).join('/')}/review`, {
      method: 'POST',
      json: { number: selected.number, event, body },
    })
    setDiff('Review submitted.')
  }
  return (
    <div className="foxops">
      <h2>Git</h2>
      <p>
        Repositories, commits, branch comparisons, open issues and pull request reviews from Gitea. Lists show up to 50
        records.
      </p>
      <select
        aria-label="Repository"
        disabled={reposLoading || busy}
        value={repo}
        onChange={(e) => onRepo(e.target.value)}
      >
        <option value="">Choose repository</option>
        {repos.map((r) => (
          <option key={r.fullName}>{r.fullName}</option>
        ))}
      </select>
      {error && (
        <div role="alert" className="ops-error">
          {error}
        </div>
      )}
      {(reposLoading || busy) && <LoadingFeedback label={reposLoading ? 'Loading repositories...' : operation} />}
      {reposLoading && !repos.length && <LoadingCards count={2} />}
      {repo && (
        <>
          <div className="ops-row">
            <label>
              Base branch
              <select value={base} onChange={(e) => setBase(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.name}>{b.name}</option>
                ))}
              </select>
            </label>
            <label>
              Compare branch
              <select value={head} onChange={(e) => setHead(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.name}>{b.name}</option>
                ))}
              </select>
            </label>
            <button
              disabled={busy || !base || !head}
              onClick={() =>
                void action('Comparing branches and loading diff...', async () => {
                  const [data, patch] = await Promise.all([
                    explore<Comparison>(repo, 'compare', { base, ref: head }),
                    apiRequest<{ diff: string }>(
                      `/git/repos/${repo.split('/').map(encodeURIComponent).join('/')}/diff?${new URLSearchParams({ base, head })}`,
                    ),
                  ])
                  setComparison(data)
                  setDiff(patch.diff)
                  setSelected(null)
                })
              }
            >
              Compare & inspect diff
            </button>
            <button
              disabled={busy || !base}
              onClick={() =>
                void action('Creating branch...', async () => {
                  const name = (await dialogs.prompt('Create branch', { message: `Branch from ${base}` }))?.trim()
                  if (!name) return
                  await apiRequest(`/git/repos/${repo.split('/').map(encodeURIComponent).join('/')}/branch`, {
                    method: 'POST',
                    json: { old_branch_name: base, new_branch_name: name },
                  })
                  setBranches(await explore<Branch[]>(repo, 'branches'))
                  setHead(name)
                })
              }
            >
              New branch
            </button>
          </div>
          {comparison && (
            <div className="ops-card">
              <h3>{comparison.total_commits ?? comparison.commits?.length ?? 0} commits</h3>
              {comparison.commits?.map((c) => (
                <div key={c.sha}>
                  <code>{c.sha.slice(0, 8)}</code> {c.commit.message}
                </div>
              ))}
            </div>
          )}
          <div className="ops-grid">
            <section className="ops-card">
              <h3>Open issues ({issues.length})</h3>
              {issues.map((i) => (
                <div key={i.number}>
                  <button
                    onClick={() => {
                      setSelected(i)
                      setDiff('')
                    }}
                  >
                    #{i.number} {i.title}
                  </button>
                </div>
              ))}
              {!busy && !error && !issues.length && <p>No open issues reported.</p>}
            </section>
            <section className="ops-card">
              <h3>Pull requests ({pulls.length})</h3>
              {pulls.map((p) => (
                <div key={p.number}>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void action('Loading pull request diff...', async () => {
                        setSelected(p)
                        const result = await apiRequest<{ diff: string }>(
                          `/git/repos/${repo.split('/').map(encodeURIComponent).join('/')}/diff?pull=${p.number}`,
                        )
                        setDiff(result.diff)
                      })
                    }
                  >
                    #{p.number} {p.title}
                  </button>
                </div>
              ))}
              {!busy && !error && !pulls.length && <p>No open pull requests reported.</p>}
            </section>
          </div>
          {selected && (
            <section className="ops-card">
              <h3>
                #{selected.number} {selected.title}
              </h3>
              <p>
                {selected.user.login} · {selected.state}
              </p>
              <pre>{selected.body || 'No description'}</pre>
              {selected.head && (
                <div className="ops-row">
                  <span>
                    {selected.head.ref} → {selected.base?.ref}
                  </span>
                  {[
                    ['COMMENT', 'Comment'],
                    ['APPROVED', 'Approve'],
                    ['REQUEST_CHANGES', 'Request changes'],
                  ].map(([event, label]) => (
                    <button
                      key={event}
                      disabled={busy}
                      onClick={() => void action('Submitting pull request review...', () => review(event))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          {diff && (
            <>
              <h3>Diff / review result</h3>
              <pre>{diff}</pre>
            </>
          )}
          <h3>Recent commits on default branch</h3>
          <CommitList key={repo} fullName={repo} refresh={0} />
        </>
      )}
    </div>
  )
}
