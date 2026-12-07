import { LoadingFeedback, UpdatedFeedback } from './Feedback'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ExternalLink, FolderGit2, FolderKanban, Plus, RefreshCw } from 'lucide-react'
import type { GitRepo, GitStatus } from '@shared/git'
import { relativeDay, toDateString } from '@/lib/dates'
import { launchApp } from '@/os/launch'
import { useRecords } from '@/os/personal/recordStore'
import { projectStore } from '@/os/personal/stores'
import { Button, EmptyState, IconButton, Select } from '@/shell/ui/controls'
import { ListItem, ListPane, SearchField, SectionTitle } from '@/shell/ui/personal'
import { CommitList } from './CommitList'
import { createProjectForRepo, fetchRepos, getGitStatus, projectForRepo } from './gitea'
import { languageLabel } from './shared'

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl bg-hover p-3 ring-1 ring-line">
      <div className="text-[0.7rem] font-semibold tracking-wide text-faint uppercase">{label}</div>
      <div className="mt-0.5 text-[1.3rem] leading-tight font-semibold tabular-nums">{value}</div>
    </div>
  )
}

const lastPush = (repo: GitRepo) => (repo.lastPushAt ? relativeDay(toDateString(repo.lastPushAt)) : 'no pushes')

export function ReposSection({ focusId }: { focusId?: string }) {
  useRecords(projectStore)
  const [status, setStatus] = useState<GitStatus | null | undefined>(undefined)
  const [repos, setRepos] = useState<GitRepo[]>([])
  const [updatedAt, setUpdatedAt] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedName, setSelectedName] = useState<string | null>(focusId ?? null)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'mine' | 'all'>('mine')
  const [refresh, setRefresh] = useState(0)

  const load = useCallback(async (fresh: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const list = await fetchRepos(fresh)
      setRepos(list)
      setUpdatedAt(Date.now())
      setSelectedName((current) => current ?? list.find((r) => r.myCommits > 0)?.fullName ?? null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void getGitStatus().then((s) => {
      setStatus(s)
      if (s?.available) void load(false)
    })
  }, [load])

  useEffect(() => {
    if (focusId) setSelectedName(focusId)
  }, [focusId])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return repos
      .filter((r) => scope === 'all' || r.myCommits > 0)
      .filter((r) => !q || [r.fullName, r.description, r.language].join('\n').toLowerCase().includes(q))
  }, [repos, query, scope])

  const selected = repos.find((r) => r.fullName === selectedName) ?? null
  const project = selected ? projectForRepo(selected.url, selected.name) : null

  if (status === undefined)
    return (
      <div className="flex-1 p-4">
        <LoadingFeedback label="Checking your Gitea connection..." />
      </div>
    )
  if (!status?.available) {
    return (
      <div className="flex-1">
        <EmptyState
          icon={<FolderGit2 size={30} />}
          title="Gitea isn't connected"
          hint={
            status?.error ??
            'Connect your account in Developer Tools > Connections. Git tools require the FoxOS server.'
          }
        />
      </div>
    )
  }

  const reload = () => {
    void load(true)
    setRefresh((n) => n + 1)
  }

  return (
    <div className="flex h-full min-w-0 flex-1">
      <ListPane
        header={
          <>
            <div className="flex gap-1.5">
              <SearchField value={query} onChange={setQuery} placeholder="Search repositories" className="flex-1" />
              <IconButton
                aria-label="Refresh"
                title="Refresh from Gitea"
                disabled={loading}
                onClick={reload}
                className="h-8 w-8"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </IconButton>
            </div>
            <Select value={scope} onChange={(e) => setScope(e.target.value as 'mine' | 'all')} className="w-full">
              <option value="mine">Repos you commit to</option>
              <option value="all">All repos you can see</option>
            </Select>
            {loading ? (
              <LoadingFeedback label="Refreshing repositories..." compact />
            ) : !error && updatedAt > 0 ? (
              <UpdatedFeedback at={updatedAt} />
            ) : null}
          </>
        }
        footer={`${status.username} on ${status.host}`}
      >
        {error && <div className="px-2 py-3 text-[0.8rem] text-red-400">{error}</div>}
        {!error && visible.length === 0 && (
          <div className="px-2 py-6 text-center text-[0.8rem] text-faint">
            {loading ? 'Loading repositories...' : 'No matching repositories'}
          </div>
        )}
        {visible.map((r) => (
          <ListItem
            key={r.fullName}
            selected={r.fullName === selectedName}
            onClick={() => setSelectedName(r.fullName)}
            title={r.name}
            meta={`${r.owner} · ${r.myCommits} commit${r.myCommits === 1 ? '' : 's'} · ${lastPush(r)}`}
          />
        ))}
      </ListPane>

      {selected ? (
        <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-6">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[0.78rem] text-faint">{selected.owner}</div>
              <div className="truncate text-[1.4rem] leading-tight font-semibold">{selected.name}</div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-[0.76rem] text-faint">
                {selected.language && <span>{languageLabel(selected.language)}</span>}
                <span>Branch {selected.defaultBranch}</span>
                {selected.private && <span>Private</span>}
                {selected.archived && <span>Archived</span>}
              </div>
            </div>
            <Button onClick={() => window.open(selected.url, '_blank', 'noopener,noreferrer')}>
              <ExternalLink size={13} /> Open on Gitea
            </Button>
          </div>
          {selected.description && <p className="text-[0.86rem] text-muted">{selected.description}</p>}

          <div className="grid grid-cols-3 gap-3">
            <Stat label="Your commits" value={selected.myCommits} />
            <Stat label={`In ${new Date().getFullYear()}`} value={selected.myCommitsThisYear} />
            <Stat label="Last push" value={<span className="text-[1rem]">{lastPush(selected)}</span>} />
          </div>

          <div className="flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-line">
            <FolderKanban size={16} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1 text-[0.84rem]">
              {project ? (
                <>
                  Tracked by the <span className="font-medium">{project.name}</span> project. Its commits show up there
                  too.
                </>
              ) : (
                <span className="text-muted">
                  Not part of a FoxOS project yet. Create one to see these commits alongside its tasks and notes.
                </span>
              )}
            </div>
            {project ? (
              <Button onClick={() => launchApp('projects', { id: project.id })}>Open project</Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => launchApp('projects', { id: createProjectForRepo(selected).id })}
              >
                <Plus size={13} /> Create project
              </Button>
            )}
          </div>

          <section>
            <SectionTitle>Commits on {selected.defaultBranch}</SectionTitle>
            <CommitList key={selected.fullName} fullName={selected.fullName} refresh={refresh} />
          </section>
        </div>
      ) : (
        <div className="flex-1">
          <EmptyState
            icon={<FolderGit2 size={30} />}
            title="No repository selected"
            hint={`Your repositories on ${status.host}, with the commits you push to them.`}
          />
        </div>
      )}
    </div>
  )
}
