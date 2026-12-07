import { GitCommitHorizontal } from 'lucide-react'
import { CommitList } from '@/apps/developer/CommitList'
import { launchApp } from '@/os/launch'
import { serverAvailable } from '@/os/widgets/api'
import type { WidgetProps } from '../types'
import { WidgetHeader, WidgetMessage } from '../ui'
import type { CommitsOptions } from '.'

export function CommitsWidget({ options, size }: WidgetProps<CommitsOptions>) {
  if (!serverAvailable())
    return (
      <WidgetMessage
        icon={<GitCommitHorizontal size={22} />}
        title="Needs the FoxOS server"
        hint="Commits come from Gitea through the server."
      />
    )
  if (!options.repo)
    return (
      <WidgetMessage
        icon={<GitCommitHorizontal size={22} />}
        title="No repository chosen"
        hint="Pick one in the widget settings."
      />
    )
  return (
    <div className="flex h-full flex-col p-3">
      <WidgetHeader
        icon={<GitCommitHorizontal size={14} />}
        title={
          <button
            type="button"
            className="hover:text-accent"
            onClick={() => launchApp('developer', { section: 'repos' })}
          >
            {options.repo}
          </button>
        }
      />
      <div className="min-h-0 flex-1 overflow-hidden">
        <CommitList fullName={options.repo} limit={Math.max(1, Math.floor((size.height - 50) / 30))} />
      </div>
    </div>
  )
}
