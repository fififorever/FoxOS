import { useEffect, useState } from 'react'
import { DoorOpen, Landmark, Pencil, Plus, Trash2 } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { fs, useFsVersion } from '@/os/fs/service'
import type { MuseumExhibit } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { memoryStore, museumStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { Button, EmptyState } from '@/shell/ui/controls'
import { ExhibitView } from './ExhibitView'
import { exhibitCover, placeholderBackground } from './shared'

export function MuseumApp({ windowId, params }: AppProps) {
  useFsVersion((s) => s.version)
  const exhibits = useRecords(museumStore)
  useRecords(memoryStore)
  const [openId, setOpenId] = useState<string | null>(typeof params.id === 'string' ? params.id : null)

  useEffect(() => {
    if (typeof params.id === 'string') setOpenId(params.id)
  }, [params.id])

  const open = exhibits.find((e) => e.id === openId) ?? null
  useWindowTitle(open ? `${open.title || 'Untitled collection'} · Collections` : 'Collections')

  const enter = (id: string | null) => {
    setOpenId(id)
    // Keep the open exhibit with the window session.
    useWindows.getState().updateParams(windowId, { id: id ?? undefined })
  }

  const create = async () => {
    const title = await dialogs.prompt('New collection', {
      message: 'Give it a name, like "Summer memories" or "First designs".',
      confirmLabel: 'Create',
    })
    if (title) enter(museumStore.create({ title: title.trim() }).id)
  }

  const rename = async (exhibit: MuseumExhibit) => {
    const title = await dialogs.prompt('Rename collection', { defaultValue: exhibit.title, confirmLabel: 'Rename' })
    if (title) museumStore.update(exhibit.id, { title: title.trim() })
  }

  const remove = async (exhibit: MuseumExhibit) => {
    const ok = await dialogs.confirm(`Delete the collection "${exhibit.title}"?`, {
      message: 'The collection and its captions are removed. Files, memories and projects inside it are not deleted.',
      confirmLabel: 'Delete collection',
      danger: true,
    })
    if (!ok) return
    museumStore.remove(exhibit.id)
    if (openId === exhibit.id) enter(null)
  }

  if (open) return <ExhibitView exhibit={open} onBack={() => enter(null)} onDelete={() => void remove(open)} />

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4 @max-2xl/app:px-4">
        <div>
          <h2 className="text-[1.2rem] font-semibold">Your collections</h2>
          <p className="text-[0.82rem] text-faint">Old projects, artwork, documents and milestones worth preserving.</p>
        </div>
        <Button variant="primary" onClick={() => void create()}>
          <Plus size={14} /> New collection
        </Button>
      </div>
      {exhibits.length === 0 ? (
        <EmptyState
          icon={<Landmark size={32} />}
          title="No collections yet"
          hint="Bring meaningful memories, documents, and milestones together."
          action={{ label: 'Create a collection', onClick: () => void create() }}
        />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] content-start gap-5 overflow-y-auto p-6 @max-2xl/app:p-4">
          {[...exhibits]
            .sort((a, b) => b.modified - a.modified)
            .map((exhibit) => {
              const cover = exhibitCover(exhibit)
              return (
                <div
                  key={exhibit.id}
                  onContextMenu={contextMenuHandler(() => [
                    { label: 'Enter', icon: DoorOpen, action: () => enter(exhibit.id) },
                    { label: 'Rename', icon: Pencil, action: () => void rename(exhibit) },
                    separator,
                    { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(exhibit) },
                  ])}
                  className="group overflow-hidden rounded-2xl bg-hover shadow-lg ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-accent/50"
                >
                  <button
                    type="button"
                    onClick={() => enter(exhibit.id)}
                    className="block aspect-[4/3] w-full overflow-hidden"
                  >
                    {cover ? (
                      <img
                        src={fs.readSync(cover)}
                        alt=""
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full items-center justify-center"
                        style={{ background: placeholderBackground(exhibit.id) }}
                      >
                        <Landmark size={40} className="text-white/40" />
                      </div>
                    )}
                  </button>
                  <div className="flex items-end justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <div className="text-[0.72rem] font-medium text-faint">Collection</div>
                      <div className="truncate text-[1.1rem] font-semibold">
                        {exhibit.title || 'Untitled collection'}
                      </div>
                      <div className="text-[0.76rem] text-faint">
                        {exhibit.items.length} item{exhibit.items.length === 1 ? '' : 's'}
                      </div>
                    </div>
                    <Button onClick={() => enter(exhibit.id)}>
                      <DoorOpen size={14} /> Open
                    </Button>
                  </div>
                </div>
              )
            })}
        </div>
      )}
    </div>
  )
}
