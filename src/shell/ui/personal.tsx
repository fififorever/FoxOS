import { useState, type MouseEvent as ReactMouseEvent, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { Paperclip, Search, Star, X } from 'lucide-react'
import { categoryOf } from '@/os/fs/mime'
import { fs, useFsVersion } from '@/os/fs/service'
import { openRecord, recordTitle, RECORD_KINDS, type RecordRef } from '@/os/personal/links'
import { cn } from '@/lib/format'
import { EntryIcon } from './EntryIcon'

/** Shared building blocks for the personal apps, so they all look like FoxOS. */

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{label}</span>
      {children}
      {hint && <span className="text-[0.72rem] text-faint">{hint}</span>}
    </div>
  )
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full resize-none rounded-lg bg-input px-2.5 py-2 text-[0.88rem] leading-relaxed text-fg ring-1 ring-line outline-none placeholder:text-faint focus:ring-2 focus:ring-accent/60',
        className,
      )}
      {...props}
    />
  )
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Search',
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <label
      className={cn(
        'flex h-8 min-w-0 items-center gap-1.5 rounded-lg bg-input px-2 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60',
        className,
      )}
    >
      <Search size={14} className="shrink-0 text-faint" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onChange('')}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[0.82rem] outline-none placeholder:text-faint"
      />
      {value && (
        <button type="button" aria-label="Clear" onClick={() => onChange('')} className="text-faint hover:text-fg">
          <X size={13} />
        </button>
      )}
    </label>
  )
}

export function Chip({
  children,
  onRemove,
  onClick,
  active,
  className,
}: {
  children: ReactNode
  onRemove?: () => void
  onClick?: () => void
  active?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 max-w-full items-center gap-1 rounded-full px-2.5 text-[0.76rem]',
        active ? 'bg-accent text-accent-fg' : 'bg-hover text-muted ring-1 ring-line',
        onClick && 'cursor-pointer hover:text-fg',
        className,
      )}
      onClick={onClick}
    >
      <span className="truncate">{children}</span>
      {onRemove && (
        <button
          type="button"
          aria-label="Remove"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          className="-mr-1 rounded-full p-0.5 opacity-60 hover:opacity-100"
        >
          <X size={11} />
        </button>
      )}
    </span>
  )
}

export function normalizeTag(tag: string): string {
  return tag.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-')
}

/** Tag editor: type and press Enter or comma; Backspace on empty removes the last tag. */
export function TagInput({
  tags,
  onChange,
  placeholder = 'Add tag',
}: {
  tags: string[]
  onChange: (tags: string[]) => void
  placeholder?: string
}) {
  const [draft, setDraft] = useState('')
  const commit = () => {
    const tag = normalizeTag(draft)
    if (tag && !tags.includes(tag)) onChange([...tags, tag])
    setDraft('')
  }
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg bg-input px-2 py-1 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
      {tags.map((tag) => (
        <Chip key={tag} onRemove={() => onChange(tags.filter((t) => t !== tag))}>
          #{tag}
        </Chip>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Backspace' && !draft && tags.length) onChange(tags.slice(0, -1))
        }}
        placeholder={tags.length ? '' : placeholder}
        className="min-w-20 flex-1 bg-transparent text-[0.82rem] outline-none placeholder:text-faint"
      />
    </div>
  )
}

/** Clickable link to another record; opens it in its own app. */
export function RecordChip({ refTo, onRemove }: { refTo: RecordRef; onRemove?: () => void }) {
  const Icon = RECORD_KINDS[refTo.kind].icon
  return (
    <span className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-lg bg-hover pr-1 pl-2 text-[0.8rem] ring-1 ring-line">
      <button
        type="button"
        onClick={() => openRecord(refTo)}
        className="flex min-w-0 items-center gap-1.5 hover:text-accent"
        title={`Open ${RECORD_KINDS[refTo.kind].label.toLowerCase()}`}
      >
        <Icon size={13} className="shrink-0 text-faint" />
        <span className="truncate">{recordTitle(refTo)}</span>
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label="Remove link"
          onClick={onRemove}
          className="rounded p-0.5 text-faint hover:text-fg"
        >
          <X size={12} />
        </button>
      )}
    </span>
  )
}

/** Attached FoxOS files: image thumbnails or file chips, each opening in its app. */
export function AttachmentStrip({
  paths,
  onRemove,
  onAdd,
  addLabel = 'Attach',
}: {
  paths: string[]
  onRemove?: (path: string) => void
  onAdd?: () => void
  addLabel?: string
}) {
  useFsVersion((s) => s.version)
  return (
    <div className="flex flex-wrap gap-2">
      {paths.map((path) => {
        const entry = fs.stat(path)
        if (!entry) {
          return (
            <Chip key={path} onRemove={onRemove && (() => onRemove(path))} className="line-through opacity-60">
              {path}
            </Chip>
          )
        }
        const isImage = entry.kind === 'file' && categoryOf(entry.mime) === 'image'
        return (
          <div key={path} className="group relative">
            <button
              type="button"
              onClick={() => openRecord({ kind: 'file', id: path })}
              title={path}
              className={cn(
                'flex items-center gap-2 overflow-hidden rounded-lg ring-1 ring-line hover:ring-accent',
                isImage ? 'h-20 w-20' : 'h-9 max-w-56 bg-hover px-2',
              )}
            >
              {isImage ? (
                <img src={fs.readSync(path)} alt={entry.name} className="h-full w-full object-cover" />
              ) : (
                <EntryIcon entry={entry} size={20} />
              )}
              {!isImage && <span className="truncate text-[0.8rem]">{entry.name}</span>}
            </button>
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove ${entry.name}`}
                onClick={() => onRemove(path)}
                className="absolute -top-1.5 -right-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-elevated text-muted shadow ring-1 ring-line group-hover:flex hover:text-fg"
              >
                <X size={11} />
              </button>
            )}
          </div>
        )
      })}
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-2.5 text-[0.8rem] text-muted hover:border-accent hover:text-fg"
        >
          <Paperclip size={13} /> {addLabel}
        </button>
      )}
    </div>
  )
}

export function StarRating({
  value,
  onChange,
  max = 5,
  label = 'Importance',
}: {
  value: number
  onChange?: (value: number) => void
  max?: number
  label?: string
}) {
  // Read-only stars render as plain elements so they can sit inside clickable cards.
  if (!onChange) {
    return (
      <span className="flex items-center gap-0.5" aria-label={`${label}: ${value} of ${max}`}>
        {Array.from({ length: max }, (_, i) => (
          <Star
            key={i}
            size={13}
            className={i < value ? 'text-accent' : 'text-line-strong'}
            fill={i < value ? 'currentColor' : 'none'}
          />
        ))}
      </span>
    )
  }
  return (
    <div className="flex items-center gap-0.5" role="radiogroup" aria-label={label}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} of ${max}`}
          onClick={() => onChange(n)}
          className={cn('p-0.5 transition hover:scale-110', n <= value ? 'text-accent' : 'text-line-strong')}
        >
          <Star size={15} fill={n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  )
}

/**
 * Left-hand list pane used by most personal apps. On a phone (mobile shell) the pane is full
 * width, and `narrowHidden` hides it while a detail view is open; neither applies on desktop.
 */
export function ListPane({
  header,
  children,
  footer,
  width = 'w-72',
  narrowHidden = false,
}: {
  header?: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: string
  narrowHidden?: boolean
}) {
  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col border-r border-line bg-sidebar @max-2xl/app:w-full @max-2xl/app:border-r-0',
        width,
        narrowHidden && '@max-2xl/app:hidden',
      )}
    >
      {header && <div className="space-y-2 p-2">{header}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">{children}</div>
      {footer && <div className="border-t border-line px-3 py-1.5 text-[0.72rem] text-faint">{footer}</div>}
    </aside>
  )
}

export function ListItem({
  selected,
  onClick,
  onContextMenu,
  title,
  meta,
  children,
}: {
  selected?: boolean
  onClick: () => void
  onContextMenu?: (e: ReactMouseEvent) => void
  title: ReactNode
  meta?: ReactNode
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={cn(
        'mb-0.5 block w-full rounded-lg px-2.5 py-2 text-left transition',
        selected ? 'bg-accent/15' : 'hover:bg-hover',
      )}
    >
      <span className="block truncate text-[0.84rem] font-medium">{title}</span>
      {meta && <span className="mt-0.5 block truncate text-[0.74rem] text-faint">{meta}</span>}
      {children}
    </button>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{children}</h3>
      {action}
    </div>
  )
}
