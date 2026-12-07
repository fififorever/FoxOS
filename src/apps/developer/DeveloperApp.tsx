import { LoadingFeedback } from './Feedback'
import { GiteaConnection } from './GiteaConnection'
import { useGitConnection } from './gitea'
import { Overview } from './Overview'
import { GitCenter } from './GitCenter'
import { ApiStudio } from './ApiStudio'
import { Documentation } from './Documentation'
import { Dependencies } from './Dependencies'
import { Designer } from './Designer'
import { JsonStudio, RegexPlayground, Playground } from './Utilities'
import { useSaved, explore, errorText } from './foxops'
import { useWindows } from '@/os/windows/store'
import './foxops.css'
import { AppLayout } from '@/shell/ui/AppLayout'
import { useEffect, useState } from 'react'
import {
  BookMarked,
  Code2,
  FolderGit2,
  GitCommitHorizontal,
  Landmark,
  Network,
  PartyPopper,
  type LucideIcon,
} from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { ActivitySection } from './ActivitySection'
import { CodeMuseumSection } from './CodeMuseumSection'
import { NotesSection } from './NotesSection'
import { ReposSection } from './ReposSection'
import { SnippetsSection } from './SnippetsSection'
import { WrappedSection } from './WrappedSection'

type SectionId =
  | 'connection'
  | 'overview'
  | 'git'
  | 'api'
  | 'docs'
  | 'dependencies'
  | 'diagram'
  | 'schema'
  | 'json'
  | 'regex'
  | 'playground'
  | 'repos'
  | 'snippets'
  | 'museum'
  | 'architecture'
  | 'journal'
  | 'activity'
  | 'wrapped'

const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', icon: FolderGit2 },
  { id: 'connection', label: 'Connections', icon: Network },
  { id: 'git', label: 'Git', icon: GitCommitHorizontal },
  { id: 'api', label: 'API Studio', icon: Network },
  { id: 'docs', label: 'Documentation', icon: BookMarked },
  { id: 'dependencies', label: 'Dependencies', icon: Code2 },
  { id: 'regex', label: 'Regex Playground', icon: Code2 },
  { id: 'json', label: 'JSON Studio', icon: Code2 },
  { id: 'playground', label: 'Code Playground', icon: Code2 },
  { id: 'diagram', label: 'Architecture Designer', icon: Network },
  { id: 'schema', label: 'Database Designer', icon: Landmark },
  { id: 'repos', label: 'Repositories', icon: FolderGit2 },
  { id: 'snippets', label: 'Snippets', icon: Code2 },
  { id: 'museum', label: 'Code Collections', icon: Landmark },
  { id: 'architecture', label: 'Architecture', icon: Network },
  { id: 'journal', label: 'Journal', icon: BookMarked },
  { id: 'activity', label: 'Activity', icon: GitCommitHorizontal },
  { id: 'wrapped', label: 'Year in Review', icon: PartyPopper },
]

const isSection = (value: unknown): value is SectionId => SECTIONS.some((s) => s.id === value)

export function DeveloperApp({ params, windowId }: AppProps) {
  const connectionVersion = useGitConnection((s) => s.version)
  const [section, setSection] = useState<SectionId>(isSection(params.section) ? params.section : 'overview')
  const [repo, saveRepo] = useSaved('selectedRepository', typeof params.repo === 'string' ? params.repo : '')
  const [branches, setBranches] = useState<{ name: string }[]>([])
  const [branch, setBranch] = useState(typeof params.branch === 'string' ? params.branch : '')
  const [branchesLoading, setBranchesLoading] = useState(false)
  const [contextError, setContextError] = useState('')
  const selectSection = (value: SectionId) => {
    setSection(value)
    useWindows.getState().updateParams(windowId, { section: value })
  }
  const selectRepo = (value: string) => {
    saveRepo(value)
    setBranch('')
    useWindows.getState().updateParams(windowId, { repo: value, branch: undefined })
  }
  useEffect(() => {
    let active = true
    setBranches([])
    setContextError('')
    setBranchesLoading(!!repo)
    if (!repo) return
    void explore<{ name: string }[]>(repo, 'branches')
      .then((list) => {
        if (active) {
          setBranches(list)
          setBranch((current) =>
            list.some((b) => b.name === current)
              ? current
              : list.find((b) => b.name === 'main' || b.name === 'master')?.name || list[0]?.name || '',
          )
        }
      })
      .catch((e) => {
        if (active) setContextError(errorText(e))
      })
      .finally(() => {
        if (active) setBranchesLoading(false)
      })
    return () => {
      active = false
    }
  }, [repo, connectionVersion])
  useEffect(() => {
    if (typeof params.repo === 'string') saveRepo(params.repo)
    if (typeof params.branch === 'string') setBranch(params.branch)
  }, [params.repo, params.branch])
  useEffect(() => {
    if (repo && branch) useWindows.getState().updateParams(windowId, { repo, branch })
  }, [repo, branch, windowId])
  const focusId = typeof params.id === 'string' ? params.id : undefined

  // Opening a specific record (from search, links or Fox) switches to its section.
  useEffect(() => {
    if (isSection(params.section)) setSection(params.section)
  }, [params.section, params.id])

  const focusFor = (id: SectionId) => (isSection(params.section) && params.section === id ? focusId : undefined)

  return (
    <AppLayout appId="developer" name="Developer Tools" sections={SECTIONS} value={section} onChange={selectSection}>
      <div className="flex h-full min-w-0 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-xs">
          <span className="min-w-0 truncate text-muted">{repo || 'Choose a repository in Overview'}</span>
          {branches.length > 0 && (
            <select
              aria-label="Active branch"
              className="rounded bg-hover px-2 py-1"
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value)
                useWindows.getState().updateParams(windowId, { branch: e.target.value })
              }}
            >
              {branches.map((b) => (
                <option key={b.name}>{b.name}</option>
              ))}
            </select>
          )}
          {branchesLoading && <LoadingFeedback label="Loading branches..." compact />}
          {contextError && <span className="text-red-400">{contextError}</span>}
        </header>
        <div key={connectionVersion} className="flex min-h-0 flex-1">
          {section === 'connection' && <GiteaConnection onChanged={() => selectRepo('')} />}
          {section === 'overview' && (
            <Overview repo={repo} branch={branch} onRepo={selectRepo} navigate={selectSection} />
          )}
          {section === 'git' && <GitCenter repo={repo} onRepo={selectRepo} />}
          {section === 'api' && <ApiStudio />}
          {section === 'docs' && <Documentation repo={repo} branch={branch} />}
          {section === 'dependencies' && <Dependencies repo={repo} branch={branch} />}
          {section === 'diagram' && <Designer key="diagram" />}
          {section === 'schema' && <Designer key="schema" database />}
          {section === 'json' && <JsonStudio />}
          {section === 'regex' && <RegexPlayground />}
          {section === 'playground' && <Playground />}
          {section === 'repos' && <ReposSection focusId={focusFor('repos')} />}
          {section === 'snippets' && <SnippetsSection focusId={focusFor('snippets')} />}
          {section === 'museum' && <CodeMuseumSection focusId={focusFor('museum')} />}
          {section === 'architecture' && (
            <NotesSection key="architecture" kind="architecture" focusId={focusFor('architecture')} />
          )}
          {section === 'journal' && <NotesSection key="journal" kind="journal" focusId={focusFor('journal')} />}
          {section === 'activity' && <ActivitySection />}
          {section === 'wrapped' && <WrappedSection />}
        </div>
      </div>
    </AppLayout>
  )
}
