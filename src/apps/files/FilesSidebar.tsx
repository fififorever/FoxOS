import { useState, type DragEvent } from 'react'
import { FOX_PATHS_MIME } from '@/os/fs/actions'
import { basename } from '@/os/fs/path'
import { fs, TRASH_PATH, useFsVersion } from '@/os/fs/service'
import { cn, formatBytes } from '@/lib/format'
import { iconForEntry } from '@/shell/ui/EntryIcon'

const PLACES = ['/', '/Desktop', '/Documents', '/Downloads', '/Pictures', '/Music']

type Props = {
  current: string
  onNavigate: (path: string) => void
  onDrop: (dir: string) => (event: DragEvent) => void
}

export function FilesSidebar({ current, onNavigate, onDrop }: Props) {
  useFsVersion((s) => s.version)
  const [hover, setHover] = useState<string | null>(null)
  const stats = fs.stats()

  const place = (path: string) => {
    const { icon: Icon } = iconForEntry({ path, kind: 'dir', mime: 'inode/directory', name: basename(path) })
    const count = path === TRASH_PATH ? fs.listSync(TRASH_PATH).length : 0
    return (
      <button
        key={path}
        type="button"
        onClick={() => onNavigate(path)}
        onDragOver={(e) => {
          if (
            path === '/' ||
            !(e.dataTransfer.types.includes(FOX_PATHS_MIME) || e.dataTransfer.types.includes('Files'))
          )
            return
          e.preventDefault()
          setHover(path)
        }}
        onDragLeave={() => setHover(null)}
        onDrop={(e) => {
          setHover(null)
          onDrop(path)(e)
        }}
        className={cn(
          'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[0.84rem] transition',
          current === path ? 'bg-accent/15 text-fg' : 'text-muted hover:bg-hover hover:text-fg',
          hover === path && 'bg-accent/25 ring-1 ring-accent',
        )}
      >
        <Icon size={16} className={current === path ? 'text-accent' : ''} />
        <span className="flex-1 truncate">{path === '/' ? 'Home' : basename(path)}</span>
        {count > 0 && <span className="text-[0.7rem] text-faint">{count}</span>}
      </button>
    )
  }

  return (
    <aside className="flex w-48 shrink-0 flex-col border-r border-line bg-sidebar p-2 @max-2xl/app:hidden">
      <div className="px-2.5 pt-1 pb-1.5 text-[0.7rem] font-semibold tracking-wide text-faint uppercase">Places</div>
      <div className="space-y-0.5">{PLACES.map(place)}</div>
      <div className="mt-3 space-y-0.5 border-t border-line pt-3">{place(TRASH_PATH)}</div>
      <div className="mt-auto px-2.5 pb-1 text-[0.72rem] leading-relaxed text-faint">
        {stats.files} files · {stats.dirs} folders
        <br />
        {formatBytes(stats.bytes)} used
      </div>
    </aside>
  )
}
