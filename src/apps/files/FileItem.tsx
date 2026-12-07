import { useEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { FOX_PATHS_MIME } from '@/os/fs/actions'
import { dirname } from '@/os/fs/path'
import type { Entry } from '@/os/fs/types'
import { useSettings } from '@/os/settings/store'
import { cn, formatBytes, formatDate } from '@/lib/format'
import { EntryIcon } from '@/shell/ui/EntryIcon'

type Props = {
  entry: Entry
  view: 'grid' | 'list'
  showPath: boolean
  selected: boolean
  cut: boolean
  renaming: boolean
  onSelect: (entry: Entry, event: ReactMouseEvent) => void
  onOpen: (entry: Entry) => void
  onRename: (entry: Entry, name: string) => void
  onCancelRename: () => void
  onContextMenu: (event: ReactMouseEvent) => void
  dragPaths: () => string[]
  onDropInto?: (event: DragEvent) => void
}

function typeLabel(entry: Entry) {
  if (entry.kind === 'dir') return 'Folder'
  const [group, sub] = entry.mime.split('/')
  return sub
    ? `${sub.replace(/^x-/, '').toUpperCase()} ${group === 'image' ? 'image' : group === 'text' ? 'text' : 'file'}`
    : 'File'
}

function RenameInput({
  entry,
  onRename,
  onCancel,
}: {
  entry: Entry
  onRename: Props['onRename']
  onCancel: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(entry.name)
  useEffect(() => {
    const input = ref.current
    if (!input) return
    input.focus()
    const dot = entry.name.lastIndexOf('.')
    input.setSelectionRange(0, entry.kind === 'file' && dot > 0 ? dot : entry.name.length)
  }, [entry])
  return (
    <input
      ref={ref}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => onRename(entry, value)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') onRename(entry, value)
        if (e.key === 'Escape') onCancel()
      }}
      className="w-full rounded bg-input px-1 text-center text-[0.8rem] text-fg ring-2 ring-accent outline-none"
    />
  )
}

export function FileItem(props: Props) {
  const { entry, view, selected } = props
  const [dropHover, setDropHover] = useState(false)
  const singleClick = useSettings((s) => s.settings.openOnSingleClick)

  const shared = {
    draggable: !props.renaming,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(FOX_PATHS_MIME, JSON.stringify(props.dragPaths()))
      e.dataTransfer.effectAllowed = 'copyMove'
    },
    onDragOver: (e: DragEvent) => {
      if (
        !props.onDropInto ||
        !(e.dataTransfer.types.includes(FOX_PATHS_MIME) || e.dataTransfer.types.includes('Files'))
      )
        return
      e.preventDefault()
      e.stopPropagation()
      setDropHover(true)
    },
    onDragLeave: () => setDropHover(false),
    onDrop: (e: DragEvent) => {
      setDropHover(false)
      props.onDropInto?.(e)
    },
    onClick: (e: ReactMouseEvent) => {
      e.stopPropagation()
      props.onSelect(entry, e)
      if (singleClick && !e.ctrlKey && !e.metaKey && !e.shiftKey) props.onOpen(entry)
    },
    onDoubleClick: () => !singleClick && props.onOpen(entry),
    onContextMenu: (e: ReactMouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      props.onContextMenu(e)
    },
  }

  const name = props.renaming ? (
    <RenameInput entry={entry} onRename={props.onRename} onCancel={props.onCancelRename} />
  ) : null

  if (view === 'grid') {
    return (
      <div
        {...shared}
        title={props.showPath ? entry.path : entry.name}
        className={cn(
          'flex cursor-default flex-col items-center gap-1.5 rounded-lg p-2 text-center',
          selected ? 'bg-accent/20 ring-1 ring-accent/40' : 'hover:bg-hover',
          dropHover && 'bg-accent/25 ring-2 ring-accent',
          props.cut && 'opacity-50',
        )}
      >
        <EntryIcon entry={entry} size={48} thumbnail />
        {name ?? (
          <span className={cn('w-full text-[0.8rem] leading-tight break-words', selected ? '' : 'line-clamp-2')}>
            {entry.name}
          </span>
        )}
        {props.showPath && !name && (
          <span className="w-full truncate text-[0.68rem] text-faint">{dirname(entry.path)}</span>
        )}
      </div>
    )
  }

  return (
    <tr
      {...shared}
      className={cn(
        'cursor-default',
        selected ? 'bg-accent/20' : 'hover:bg-hover',
        dropHover && 'bg-accent/25 outline-2 outline-accent',
        props.cut && 'opacity-50',
      )}
    >
      <td className="truncate px-3 py-1">
        <span className="flex items-center gap-2">
          <EntryIcon entry={entry} size={20} />
          {name ?? (
            <span className="truncate">
              {entry.name}
              {props.showPath && <span className="ml-2 text-faint">{dirname(entry.path)}</span>}
            </span>
          )}
        </span>
      </td>
      <td className="truncate px-3 py-1 text-muted">{formatDate(entry.modified)}</td>
      <td className="truncate px-3 py-1 text-muted">{entry.kind === 'dir' ? '-' : formatBytes(entry.size)}</td>
      <td className="truncate px-3 py-1 text-muted">{typeLabel(entry)}</td>
    </tr>
  )
}
