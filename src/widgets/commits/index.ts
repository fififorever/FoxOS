import { GitCommitHorizontal } from 'lucide-react'
import { fetchRepos, getGitStatus } from '@/apps/developer/gitea'
import { load } from '../load'
import { defineWidget } from '../types'

export type CommitsOptions = { repo: string }

export const commitsWidget = defineWidget<CommitsOptions>({
  kind: 'commits',
  name: 'Recent commits',
  description: 'The latest commits on one of your Gitea repositories',
  icon: GitCommitHorizontal,
  category: 'FoxOS',
  defaultSize: { w: 4, h: 3 },
  minSize: { w: 3, h: 2 },
  needsServer: true,
  defaults: { repo: '' },
  options: [
    {
      key: 'repo',
      label: 'Repository',
      type: 'dynamic-select',
      empty: 'Connect your Gitea account in FoxOps > Gitea Connection.',
      load: async () =>
        (await getGitStatus())?.available
          ? (await fetchRepos()).map((r) => ({ value: r.fullName, label: r.fullName }))
          : [],
    },
  ],
  component: load(() => import('./CommitsWidget'), 'CommitsWidget'),
})
