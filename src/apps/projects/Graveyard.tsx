import { ExternalLink, RotateCcw } from 'lucide-react'
import type { Project } from '@/os/personal/models'
import { logProjectActivity, projectRelations, setProjectStatus } from '@/os/personal/services'
import { dialogs } from '@/os/ui/dialogs'
import { EmptyState } from '@/shell/ui/controls'

function Tombstone({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 21V10a6 6 0 0 1 12 0v11" />
      <path d="M4 21h16" />
      <path d="M12 8v6M9.5 10.5h5" />
    </svg>
  )
}

const year = (time: number) => new Date(time).getFullYear()

/** The Project Graveyard: abandoned projects, preserved with what happened and what was learned. */
export function Graveyard({ projects, onOpen }: { projects: Project[]; onOpen: (id: string) => void }) {
  const sorted = [...projects].sort(
    (a, b) => (b.epitaph?.abandonedAt ?? b.modified) - (a.epitaph?.abandonedAt ?? a.modified),
  )

  const resurrect = async (project: Project) => {
    const ok = await dialogs.confirm(`Bring "${project.name}" back?`, {
      message: 'It will return to your projects as Paused. Its history stays intact.',
      confirmLabel: 'Resurrect',
    })
    if (!ok) return
    setProjectStatus(project.id, 'paused')
    logProjectActivity(project.id, 'Brought back from the Graveyard')
    onOpen(project.id)
  }

  return (
    <div className="h-full overflow-y-auto bg-surface-solid">
      <div className="px-8 pt-8 pb-4 text-center">
        <div className="inline-flex text-stone-400">
          <Tombstone size={34} />
        </div>
        <h2 className="mt-2 text-[1.4rem] font-semibold text-fg">Abandoned Projects</h2>
        <p className="mx-auto mt-1 max-w-md text-[0.86rem] text-muted">
          Keep what you learned from the projects you chose to leave behind.
        </p>
      </div>
      {sorted.length === 0 ? (
        <div className="h-64">
          <EmptyState
            icon={<Tombstone size={28} />}
            title="Nothing buried here"
            hint="When you set a project to Abandoned, it gets a plaque here with why it ended and what you learned."
          />
        </div>
      ) : (
        <div className="grid gap-5 px-8 pb-10 [grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))] @max-2xl/app:px-4">
          {sorted.map((project) => {
            const relations = projectRelations(project.id)
            const end = project.epitaph?.abandonedAt ?? project.modified
            return (
              <article
                key={project.id}
                className="flex flex-col rounded-t-[120px] rounded-b-xl border border-stone-500/30 bg-[linear-gradient(180deg,#3a3835,#2a2826)] px-5 pt-9 pb-4 text-stone-200 shadow-[inset_0_2px_0_rgb(255_255_255/0.06),0_14px_30px_-12px_rgb(0_0_0/0.7)]"
              >
                <div className="text-center">
                  <div className="text-[1.2rem]" aria-hidden>
                    ☠
                  </div>
                  <h3 className="mt-1 text-[1.02rem] font-semibold">{project.name}</h3>
                  <div className="mt-0.5 font-mono text-[0.78rem] text-stone-400">
                    {year(project.created)} → {year(end)}
                  </div>
                </div>
                <div className="mt-4 flex-1 space-y-2.5 text-[0.82rem]">
                  <div>
                    <div className="text-[0.66rem] tracking-widest text-stone-500 uppercase">Abandoned because</div>
                    <div className="text-stone-200">{project.epitaph?.reason || 'No reason recorded.'}</div>
                  </div>
                  {project.epitaph?.lesson && (
                    <div>
                      <div className="text-[0.66rem] tracking-widest text-stone-500 uppercase">Lesson</div>
                      <div className="text-stone-200 italic">{project.epitaph.lesson}</div>
                    </div>
                  )}
                  {project.epitaph?.finalState && (
                    <div>
                      <div className="text-[0.66rem] tracking-widest text-stone-500 uppercase">Final state</div>
                      <div className="text-stone-300">{project.epitaph.finalState}</div>
                    </div>
                  )}
                </div>
                <div className="mt-4 border-t border-stone-500/20 pt-3 text-[0.72rem] text-stone-400">
                  {project.files.length} files · {relations.notes.length} notes · {relations.journal.length} journal
                  entries · {project.tasks.filter((t) => t.done).length}/{project.tasks.length} tasks done
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onOpen(project.id)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/5 py-1.5 text-[0.8rem] hover:bg-white/10"
                  >
                    <ExternalLink size={13} /> Open
                  </button>
                  <button
                    type="button"
                    onClick={() => void resurrect(project)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/5 py-1.5 text-[0.8rem] hover:bg-white/10"
                  >
                    <RotateCcw size={13} /> Resurrect
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
