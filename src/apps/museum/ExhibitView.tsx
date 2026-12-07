import { useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  ImagePlus,
  Landmark,
  Plus,
  Trash2,
  Wallpaper,
  X,
} from 'lucide-react'
import { fs, useFsVersion } from '@/os/fs/service'
import type { MuseumExhibit, MuseumItem } from '@/os/personal/models'
import { openRecord, RECORD_KINDS } from '@/os/personal/links'
import { useRecords } from '@/os/personal/recordStore'
import { pickFiles, pickMemory, pickProject, PROJECT_STATUS_LABELS } from '@/os/personal/services'
import { memoryStore, museumStore, projectStore } from '@/os/personal/stores'
import { useContextMenu } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { uid } from '@/lib/id'
import { formatDay } from '@/lib/dates'
import { cn } from '@/lib/format'
import { Button, EmptyState, IconButton } from '@/shell/ui/controls'
import { EntryIcon } from '@/shell/ui/EntryIcon'
import { TextArea } from '@/shell/ui/personal'
import { isImagePath, itemImage } from './shared'

type Props = { exhibit: MuseumExhibit; onBack: () => void; onDelete: () => void }

export function ExhibitView({ exhibit, onBack, onDelete }: Props) {
  useFsVersion((s) => s.version)
  useRecords(memoryStore)
  useRecords(projectStore)
  const [lightbox, setLightbox] = useState<number | null>(null)

  const setItems = (items: MuseumItem[]) => museumStore.update(exhibit.id, { items })
  const updateItem = (id: string, change: Partial<MuseumItem>) =>
    setItems(exhibit.items.map((i) => (i.id === id ? ({ ...i, ...change } as MuseumItem) : i)))
  const removeItem = (id: string) => setItems(exhibit.items.filter((i) => i.id !== id))
  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= exhibit.items.length) return
    const items = [...exhibit.items]
    ;[items[index], items[target]] = [items[target], items[index]]
    setItems(items)
  }
  const add = (items: MuseumItem[]) => items.length && setItems([...exhibit.items, ...items])
  const base = () => ({ id: uid(), caption: '', added: Date.now() })

  const addMenu = (x: number, y: number) =>
    useContextMenu.getState().open(x, y, [
      {
        label: 'Images or files',
        icon: ImagePlus,
        action: async () =>
          add(
            (await pickFiles({ uploadDir: '/Pictures/Museum', title: 'Add to exhibit' })).map((path) => ({
              ...base(),
              kind: 'file' as const,
              path,
            })),
          ),
      },
      {
        label: 'Memory',
        icon: RECORD_KINDS.memory.icon,
        action: async () => {
          const memoryId = await pickMemory()
          if (memoryId) add([{ ...base(), kind: 'memory', memoryId }])
        },
      },
      {
        label: 'Project',
        icon: FolderKanban,
        action: async () => {
          const projectId = await pickProject({ title: 'Add a project to the exhibit' })
          if (projectId) add([{ ...base(), kind: 'project', projectId }])
        },
      },
      {
        label: 'Text plaque',
        icon: FileText,
        action: async () => {
          const title = await dialogs.prompt('Plaque title', { confirmLabel: 'Next' })
          if (!title) return
          const body =
            (await dialogs.prompt(title, {
              multiline: true,
              message: 'What should the plaque say?',
              confirmLabel: 'Add plaque',
            })) ?? ''
          add([{ ...base(), kind: 'text', title: title.trim(), body }])
        },
      },
    ])

  // Lightbox cycles through every item that has an image.
  const imageItems = exhibit.items.filter((i) => itemImage(i))

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <IconButton aria-label="Back to collections" title="Back to collections" onClick={onBack}>
          <ArrowLeft size={16} />
        </IconButton>
        <span className="mr-auto text-[0.8rem] text-muted">Collections</span>
        <Button variant="primary" onClick={(e) => addMenu(e.clientX, e.clientY + 12)}>
          <Plus size={14} /> Add item
        </Button>
        <IconButton aria-label="Delete collection" title="Delete collection" onClick={onDelete}>
          <Trash2 size={15} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="mx-auto max-w-5xl px-8 pt-8 pb-4 text-center">
          <div className="text-[0.72rem] font-semibold tracking-[0.3em] text-accent uppercase">Exhibit</div>
          <input
            value={exhibit.title}
            onChange={(e) => museumStore.update(exhibit.id, { title: e.target.value })}
            placeholder="Collection title"
            aria-label="Collection title"
            className="mt-1 w-full bg-transparent text-center font-serif text-[2rem] font-semibold outline-none placeholder:text-faint"
          />
          <TextArea
            rows={2}
            value={exhibit.description}
            onChange={(e) => museumStore.update(exhibit.id, { description: e.target.value })}
            placeholder="What is this collection about?"
            className="mx-auto mt-2 max-w-2xl bg-transparent text-center text-muted ring-0 focus:ring-1"
          />
          <div className="mt-2 text-[0.76rem] text-faint">
            {exhibit.items.length} item{exhibit.items.length === 1 ? '' : 's'}
          </div>
        </header>

        {exhibit.items.length === 0 ? (
          <div className="h-80">
            <EmptyState
              icon={<Landmark size={30} />}
              title="This collection is empty"
              hint="Add photos, screenshots, files, memories, projects, or a written note."
              action={{
                label: 'Add the first item',
                onClick: () => addMenu(window.innerWidth / 2, window.innerHeight / 2),
              }}
            />
          </div>
        ) : (
          <div className="mx-auto grid max-w-5xl grid-flow-dense auto-rows-[180px] grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4 px-8 pb-10">
            {exhibit.items.map((item, index) => {
              const image = itemImage(item)
              // Every third image takes a larger frame for a gallery rhythm.
              const large = item.kind === 'file' && image && index % 3 === 0
              return (
                <ItemFrame
                  key={item.id}
                  className={cn(large ? 'col-span-2 row-span-2' : image || item.kind === 'text' ? 'row-span-2' : '')}
                  caption={item.caption}
                  onCaption={(caption) => updateItem(item.id, { caption })}
                  onMoveLeft={index > 0 ? () => move(index, -1) : undefined}
                  onMoveRight={index < exhibit.items.length - 1 ? () => move(index, 1) : undefined}
                  onSetCover={image ? () => museumStore.update(exhibit.id, { cover: image }) : undefined}
                  isCover={!!image && exhibit.cover === image}
                  onRemove={() => removeItem(item.id)}
                >
                  <ItemBody
                    item={item}
                    onOpenImage={() => setLightbox(imageItems.findIndex((i) => i.id === item.id))}
                  />
                </ItemFrame>
              )
            })}
          </div>
        )}
      </div>

      {lightbox !== null && imageItems[lightbox] && (
        <Lightbox
          item={imageItems[lightbox]}
          position={`${lightbox + 1} / ${imageItems.length}`}
          onClose={() => setLightbox(null)}
          onStep={(delta) => setLightbox((lightbox + delta + imageItems.length) % imageItems.length)}
        />
      )}
    </div>
  )
}

function ItemFrame(props: {
  className?: string
  caption: string
  onCaption: (caption: string) => void
  onMoveLeft?: () => void
  onMoveRight?: () => void
  onSetCover?: () => void
  isCover: boolean
  onRemove: () => void
  children: ReactNode
}) {
  return (
    <figure className={cn('group relative flex min-h-0 flex-col', props.className)}>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-hover shadow-lg ring-1 ring-line">
        {props.children}
        <div className="absolute top-2 right-2 hidden gap-1 rounded-lg bg-black/60 p-1 text-white backdrop-blur group-hover:flex">
          {props.onMoveLeft && (
            <ToolButton label="Move earlier" onClick={props.onMoveLeft}>
              <ChevronLeft size={14} />
            </ToolButton>
          )}
          {props.onMoveRight && (
            <ToolButton label="Move later" onClick={props.onMoveRight}>
              <ChevronRight size={14} />
            </ToolButton>
          )}
          {props.onSetCover && (
            <ToolButton label={props.isCover ? 'This is the cover' : 'Set as cover'} onClick={props.onSetCover}>
              <Wallpaper size={14} className={props.isCover ? 'text-accent' : ''} />
            </ToolButton>
          )}
          <ToolButton label="Remove from exhibit" onClick={props.onRemove}>
            <X size={14} />
          </ToolButton>
        </div>
      </div>
      <input
        value={props.caption}
        onChange={(e) => props.onCaption(e.target.value)}
        placeholder="Add a caption"
        aria-label="Caption"
        className="mt-1.5 w-full bg-transparent text-center text-[0.78rem] text-muted italic outline-none placeholder:text-transparent group-hover:placeholder:text-faint focus:placeholder:text-faint"
      />
    </figure>
  )
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-6 w-6 items-center justify-center rounded hover:bg-white/20"
    >
      {children}
    </button>
  )
}

function ItemBody({ item, onOpenImage }: { item: MuseumItem; onOpenImage: () => void }) {
  switch (item.kind) {
    case 'file': {
      const entry = fs.stat(item.path)
      if (!entry) return <Missing text={`File no longer exists: ${item.path}`} />
      if (isImagePath(item.path)) {
        return (
          <button type="button" onClick={onOpenImage} className="h-full w-full">
            <img
              src={fs.readSync(item.path)}
              alt={item.caption || entry.name}
              className="h-full w-full object-cover transition duration-300 hover:scale-[1.02]"
            />
          </button>
        )
      }
      return (
        <button
          type="button"
          onClick={() => openRecord({ kind: 'file', id: item.path })}
          className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 hover:bg-hover"
        >
          <EntryIcon entry={entry} size={52} />
          <span className="max-w-full truncate text-[0.84rem] font-medium">{entry.name}</span>
          <span className="text-[0.7rem] text-faint">{entry.path}</span>
        </button>
      )
    }
    case 'memory': {
      const memory = memoryStore.get(item.memoryId)
      if (!memory) return <Missing text="This memory was deleted" />
      const image = memory.images.find(isImagePath)
      return (
        <button
          type="button"
          onClick={() => openRecord({ kind: 'memory', id: memory.id })}
          className="relative flex h-full w-full flex-col justify-end text-left"
        >
          {image ? (
            <img src={fs.readSync(image)} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#d2577a]/30 to-transparent" />
          )}
          <div className="relative bg-gradient-to-t from-black/80 to-transparent p-3 pt-10 text-white">
            <div className="text-[0.66rem] tracking-wider uppercase opacity-80">
              Memory · {formatDay(memory.date, { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
            <div className="truncate text-[0.92rem] font-semibold">{memory.title || 'Untitled memory'}</div>
          </div>
        </button>
      )
    }
    case 'project': {
      const project = projectStore.get(item.projectId)
      if (!project) return <Missing text="This project was deleted" />
      return (
        <button
          type="button"
          onClick={() => openRecord({ kind: 'project', id: project.id })}
          className="flex h-full w-full flex-col items-start justify-between bg-gradient-to-br from-[#4f7fd9]/20 to-transparent p-4 text-left hover:from-[#4f7fd9]/30"
        >
          <FolderKanban size={22} className="text-[#7ea4ec]" />
          <div className="min-w-0">
            <div className="text-[0.66rem] tracking-wider text-faint uppercase">
              Project · {PROJECT_STATUS_LABELS[project.status]}
            </div>
            <div className="truncate text-[1rem] font-semibold">{project.name}</div>
            {project.description && (
              <div className="mt-1 line-clamp-2 text-[0.78rem] text-muted">{project.description}</div>
            )}
          </div>
        </button>
      )
    }
    case 'text':
      return (
        <div className="flex h-full flex-col overflow-y-auto bg-[#d9c7a3]/90 p-5 text-[#2b2318]">
          <div className="font-serif text-[1.05rem] font-semibold">{item.title}</div>
          <div className="mt-2 text-[0.82rem] leading-relaxed whitespace-pre-wrap">{item.body}</div>
        </div>
      )
  }
}

function Missing({ text }: { text: string }) {
  return <div className="flex h-full items-center justify-center p-4 text-center text-[0.8rem] text-faint">{text}</div>
}

function Lightbox({
  item,
  position,
  onClose,
  onStep,
}: {
  item: MuseumItem
  position: string
  onClose: () => void
  onStep: (delta: number) => void
}) {
  const image = itemImage(item)!
  return (
    <div
      className="animate-fade-in absolute inset-0 z-20 flex flex-col bg-black/90 outline-none"
      tabIndex={-1}
      ref={(el) => el?.focus()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        if (e.key === 'ArrowRight') onStep(1)
        if (e.key === 'ArrowLeft') onStep(-1)
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex items-center justify-between px-4 py-2 text-white/70">
        <span className="text-[0.8rem] tabular-nums">{position}</span>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="rounded p-1 hover:bg-white/10 hover:text-white"
        >
          <X size={18} />
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-14"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <button
          type="button"
          aria-label="Previous"
          onClick={() => onStep(-1)}
          className="absolute left-3 rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={24} />
        </button>
        <img src={fs.readSync(image)} alt={item.caption} className="max-h-full max-w-full object-contain shadow-2xl" />
        <button
          type="button"
          aria-label="Next"
          onClick={() => onStep(1)}
          className="absolute right-3 rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white"
        >
          <ChevronRight size={24} />
        </button>
      </div>
      <div className="min-h-12 px-6 py-3 text-center text-[0.9rem] text-white/80 italic">
        {item.caption || (item.kind === 'memory' ? memoryStore.get(item.memoryId)?.title : '')}
      </div>
    </div>
  )
}
