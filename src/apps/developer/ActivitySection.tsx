import { useMemo } from 'react'
import { GitCommitHorizontal, Info, Trash2 } from 'lucide-react'
import type { DevActivity } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { devActivityStore, projectStore } from '@/os/personal/stores'
import { dialogs } from '@/os/ui/dialogs'
import { formatDay } from '@/lib/dates'
import { Button, EmptyState, IconButton, TextInput } from '@/shell/ui/controls'
import { LanguageSelect, ProjectLink } from './shared'

export function ActivitySection() {
  const entries = useRecords(devActivityStore)
  useRecords(projectStore)
  const sorted = useMemo(
    () => [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created),
    [entries],
  )

  const add = () =>
    devActivityStore.create({ language: sorted[0]?.language ?? 'TypeScript', projectId: sorted[0]?.projectId ?? null })
  const update = (id: string, change: Partial<DevActivity>) => devActivityStore.update(id, change)
  const remove = async (entry: DevActivity) => {
    if (await dialogs.confirm('Delete this activity entry?', { confirmLabel: 'Delete', danger: true }))
      devActivityStore.remove(entry.id)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <div className="mr-auto">
          <div className="text-[0.95rem] font-semibold">Activity</div>
          <div className="text-[0.74rem] text-faint">
            A manual log of what you worked on. Wrapped combines it with your Gitea commits.
          </div>
        </div>
        <Button variant="primary" onClick={add}>
          <GitCommitHorizontal size={14} /> Log activity
        </Button>
      </div>
      <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg bg-hover px-3 py-2 text-[0.78rem] text-muted ring-1 ring-line">
        <Info size={14} className="mt-0.5 shrink-0 text-accent" />
        Commits pushed to your connected Gitea instance are added to Wrapped automatically. Log work from anywhere else
        here, so it isn't counted twice.
      </div>
      {sorted.length === 0 ? (
        <EmptyState
          icon={<GitCommitHorizontal size={30} />}
          title="No activity logged"
          hint="Log a session: the day, project, main language and roughly how many commits."
          action={{ label: 'Log activity', onClick: add }}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <table className="w-full text-[0.82rem]">
            <thead className="text-left text-[0.72rem] text-faint">
              <tr>
                <th className="pb-2 font-medium">Date</th>
                <th className="pb-2 font-medium">Project</th>
                <th className="pb-2 font-medium">Language</th>
                <th className="pb-2 font-medium">Commits</th>
                <th className="pb-2 font-medium">Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sorted.map((entry) => (
                <tr key={entry.id} className="border-t border-line align-middle">
                  <td className="py-2 pr-2">
                    <TextInput
                      type="date"
                      value={entry.date}
                      title={formatDay(entry.date)}
                      onChange={(e) => e.target.value && update(entry.id, { date: e.target.value })}
                      className="w-36"
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <ProjectLink
                      projectId={entry.projectId}
                      onChange={(projectId) => update(entry.id, { projectId })}
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <LanguageSelect value={entry.language} onChange={(language) => update(entry.id, { language })} />
                  </td>
                  <td className="py-2 pr-2">
                    <TextInput
                      type="number"
                      min={0}
                      value={entry.commits}
                      onChange={(e) =>
                        update(entry.id, { commits: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                      className="w-20"
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <TextInput
                      value={entry.note}
                      onChange={(e) => update(entry.id, { note: e.target.value })}
                      placeholder="What you did"
                    />
                  </td>
                  <td className="py-2 text-right">
                    <IconButton aria-label="Delete entry" title="Delete" onClick={() => void remove(entry)}>
                      <Trash2 size={14} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
