import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Search } from 'lucide-react'
import { useDialogs } from '@/os/ui/dialogs'
import { cn } from '@/lib/format'
import { Button, TextInput } from '../ui/controls'
import { trapFocus } from '../ui/focus'

type Request = NonNullable<ReturnType<typeof useDialogs.getState>['current']>

/** Renders system modal dialogs (prompt/confirm/pick) requested through the dialogs service. */
export function DialogHost() {
  const current = useDialogs((s) => s.current)
  // Remount per request so each dialog starts from its own default value.
  if (!current) return null
  return current.kind === 'pick' ? (
    <PickDialog key={current.id} request={current} />
  ) : (
    <Dialog key={current.id} request={current} />
  )
}

function Frame({
  title,
  message,
  onCancel,
  onConfirm,
  children,
  wide,
}: {
  title: string
  message?: string
  onCancel: () => void
  onConfirm: () => void
  children: ReactNode
  wide?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    return () => {
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  return (
    <div
      className="animate-fade-in fixed inset-0 z-[9500] flex items-center justify-center bg-black/35"
      onPointerDown={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={(e) => {
        trapFocus(e, panel.current)
        e.stopPropagation()
        if (e.key === 'Escape') onCancel()
        else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') onConfirm()
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onConfirm()
      }}
    >
      <div
        ref={panel}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'animate-pop-in glass max-h-[calc(100dvh-32px)] max-w-[calc(100vw-32px)] overflow-y-auto rounded-2xl bg-elevated p-5 text-fg shadow-window',
          wide ? 'w-[460px]' : 'w-96',
        )}
      >
        <div className="text-[0.98rem] font-semibold">{title}</div>
        {message && <div className="mt-1.5 text-[0.86rem] whitespace-pre-line text-muted">{message}</div>}
        {children}
      </div>
    </div>
  )
}

function Dialog({ request }: { request: Exclude<Request, { kind: 'pick' }> }) {
  const finish = useDialogs((s) => s.finish)
  const [value, setValue] = useState(request.kind === 'prompt' ? request.defaultValue : '')
  const inputRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const input = inputRef.current
    if (request.kind === 'prompt' && input) {
      input.focus()
      // Select the name without its extension, like a file manager would.
      const dot = request.defaultValue.lastIndexOf('.')
      input.setSelectionRange(0, dot > 0 ? dot : request.defaultValue.length)
    } else if (areaRef.current) {
      areaRef.current.focus()
    } else {
      confirmRef.current?.focus()
    }
  }, [request])

  const resolve = (accepted: boolean) => {
    if (request.kind === 'prompt') request.resolve(accepted && value.trim() ? value : null)
    else request.resolve(accepted)
    finish()
  }

  return (
    <Frame
      title={request.title}
      message={request.message}
      onCancel={() => resolve(false)}
      onConfirm={() => resolve(true)}
      wide={request.kind === 'prompt' && request.multiline}
    >
      {request.kind === 'prompt' &&
        (request.multiline ? (
          <textarea
            ref={areaRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            rows={5}
            className="mt-4 w-full resize-none rounded-lg bg-input px-2.5 py-2 text-[0.88rem] text-fg ring-1 ring-line outline-none placeholder:text-faint focus:ring-2 focus:ring-accent/60"
          />
        ) : (
          <TextInput
            ref={inputRef}
            type={request.secret ? 'password' : 'text'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="mt-4"
          />
        ))}
      <div className="mt-5 flex items-center justify-end gap-2">
        {request.kind === 'prompt' && request.multiline && (
          <span className="mr-auto text-[0.72rem] text-faint">Ctrl+Enter to confirm</span>
        )}
        <Button onClick={() => resolve(false)}>Cancel</Button>
        <Button
          ref={confirmRef}
          variant={request.kind === 'confirm' && request.danger ? 'danger' : 'primary'}
          onClick={() => resolve(true)}
        >
          {request.confirmLabel}
        </Button>
      </div>
    </Frame>
  )
}

function PickDialog({ request }: { request: Extract<Request, { kind: 'pick' }> }) {
  const finish = useDialogs((s) => s.finish)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>(request.selected)
  const [active, setActive] = useState(0)

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? request.items.filter((i) => `${i.label} ${i.detail ?? ''}`.toLowerCase().includes(q)) : request.items
  }, [query, request.items])

  const resolve = (value: string[] | null) => {
    request.resolve(value)
    finish()
  }
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const choose = (id: string | undefined) => {
    if (!id) return
    if (request.multiple) toggle(id)
    else resolve([id])
  }

  return (
    <Frame
      title={request.title}
      message={request.message}
      wide
      onCancel={() => resolve(null)}
      onConfirm={() => (request.multiple ? resolve(selected) : choose(visible[active]?.id))}
    >
      <label className="mt-4 flex h-9 items-center gap-2 rounded-lg bg-input px-2.5 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
        <Search size={14} className="text-faint" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, visible.length - 1))
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            else if (e.key === ' ' && request.multiple && visible[active]) {
              e.preventDefault()
              toggle(visible[active].id)
            } else return
            e.preventDefault()
          }}
          placeholder="Filter"
          className="flex-1 bg-transparent text-[0.86rem] outline-none placeholder:text-faint"
        />
      </label>
      <div className="mt-2 max-h-72 min-h-24 overflow-y-auto">
        {request.items.length === 0 && (
          <div className="py-8 text-center text-[0.82rem] text-faint">{request.emptyText}</div>
        )}
        {request.items.length > 0 && visible.length === 0 && (
          <div className="py-8 text-center text-[0.82rem] text-faint">No matches</div>
        )}
        {visible.map((item, index) => {
          const isSelected = selected.includes(item.id)
          return (
            <button
              key={item.id}
              type="button"
              onMouseMove={() => setActive(index)}
              onClick={() => choose(item.id)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left',
                index === active && 'bg-accent/15',
              )}
            >
              {request.multiple && (
                <span
                  className={cn(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded ring-1',
                    isSelected ? 'bg-accent text-accent-fg ring-accent' : 'ring-line-strong',
                  )}
                >
                  {isSelected && <Check size={11} />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.86rem]">{item.label}</span>
                {item.detail && <span className="block truncate text-[0.74rem] text-faint">{item.detail}</span>}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        {request.multiple && <span className="mr-auto text-[0.74rem] text-faint">{selected.length} selected</span>}
        <Button onClick={() => resolve(null)}>Cancel</Button>
        {request.multiple && (
          <Button variant="primary" onClick={() => resolve(selected)}>
            {request.confirmLabel}
          </Button>
        )}
      </div>
    </Frame>
  )
}
