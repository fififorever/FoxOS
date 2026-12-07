import { LoadingFeedback } from './Feedback'
import { useEffect, useState } from 'react'
import type { GitCommit } from '@shared/git'
import { relativeDay, toDateString } from '@/lib/dates'
import { cn } from '@/lib/format'
import { commitTitle, fetchCommits, useGitConnection } from './gitea'

/** Commits on a repo's default branch, newest first, straight from Gitea. `refresh` reloads them. */
export function CommitList({ fullName, limit, refresh = 0 }: { fullName: string; limit?: number; refresh?: number }) {
  const connectionVersion = useGitConnection((s) => s.version)
  const [commits, setCommits] = useState<GitCommit[]>([])
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setCommits([])
    setError(null)
    fetchCommits(fullName, 1)
      .then((list) => {
        if (cancelled) return
        setCommits(list)
        setPage(1)
        setMore(list.length >= 30)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [fullName, refresh, connectionVersion])

  const loadMore = async () => {
    const version = connectionVersion
    setLoading(true)
    try {
      const next = await fetchCommits(fullName, page + 1)
      if (useGitConnection.getState().version !== version) return
      setCommits((c) => [...c, ...next])
      setPage(page + 1)
      setMore(next.length >= 30)
    } catch (e) {
      if (useGitConnection.getState().version !== version) return
      setError((e as Error).message)
    } finally {
      if (useGitConnection.getState().version === version) setLoading(false)
    }
  }

  const shown = limit ? commits.slice(0, limit) : commits
  if (error) return <div className="text-[0.8rem] text-red-400">{error}</div>
  if (loading && commits.length === 0) return <LoadingFeedback label="Loading commits..." compact />
  if (commits.length === 0) return <div className="text-[0.8rem] text-faint">No commits yet.</div>

  return (
    <div>
      <ul className="space-y-0.5">
        {shown.map((c) => (
          <li key={c.sha} className="flex items-baseline gap-3 rounded-lg px-1 py-1 text-[0.84rem] hover:bg-hover">
            <span className="w-24 shrink-0 text-[0.74rem] text-faint" title={new Date(c.at).toLocaleString()}>
              {relativeDay(toDateString(c.at))}
            </span>
            <span className="min-w-0 flex-1 truncate" title={c.message}>
              {commitTitle(c)}
            </span>
            <span className={cn('max-w-32 shrink-0 truncate text-[0.74rem]', c.mine ? 'text-faint' : 'text-muted')}>
              {c.mine ? 'you' : c.authorName}
            </span>
            <a
              href={c.url}
              target="_blank"
              rel="noreferrer noopener"
              className="shrink-0 font-mono text-[0.74rem] text-faint hover:text-accent hover:underline"
            >
              {c.sha.slice(0, 7)}
            </a>
          </li>
        ))}
      </ul>
      {!limit && more && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMore()}
          className="mt-2 text-[0.78rem] text-faint hover:text-fg disabled:opacity-50"
        >
          {loading ? 'Loading...' : 'Load older commits'}
        </button>
      )}
    </div>
  )
}
