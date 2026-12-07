import { useEffect, useMemo, useState } from 'react'
import { Gift, Hourglass, Lock, LockOpen, MailOpen, Plus, Trash2 } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import type { TimeCapsule } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { pickFiles } from '@/os/personal/services'
import { capsuleStore } from '@/os/personal/stores'
import { contextMenuHandler } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { MobileBack } from '@/shell/ui/MobileTabs'
import { addDays, fromDateString, toDateString, today } from '@/lib/dates'
import { cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { Button, EmptyState, IconButton, TextInput } from '@/shell/ui/controls'
import { AttachmentStrip, Field, ListItem, ListPane, TextArea } from '@/shell/ui/personal'

type CapsuleState = 'locked' | 'available' | 'opened'

const stateOf = (capsule: TimeCapsule, now: number): CapsuleState =>
  capsule.openedAt ? 'opened' : capsule.unlockAt > now ? 'locked' : 'available'

function countdown(unlockAt: number, now: number): string {
  const ms = unlockAt - now
  if (ms <= 0) return 'Ready to open'
  const days = Math.floor(ms / 86_400_000)
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'}`
  const hours = Math.floor(ms / 3_600_000)
  if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'}`
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

const formatUnlock = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

function addMonths(date: string, months: number): string {
  const d = fromDateString(date)
  d.setMonth(d.getMonth() + months)
  return toDateString(d)
}

const PRESETS: { label: string; date: () => string }[] = [
  { label: '1 month', date: () => addMonths(today(), 1) },
  { label: '1 year', date: () => addMonths(today(), 12) },
  { label: '5 years', date: () => addMonths(today(), 60) },
  { label: 'Next New Year', date: () => `${new Date().getFullYear() + 1}-01-01` },
]

function CreateCapsule({ onCreated, onCancel }: { onCreated: (id: string) => void; onCancel?: () => void }) {
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [date, setDate] = useState(PRESETS[1].date())
  const [attachments, setAttachments] = useState<string[]>([])
  const unlockAt = fromDateString(date).getTime()
  const valid = date > today() && (title.trim() || message.trim())

  const seal = async () => {
    if (!valid) return
    const ok = await dialogs.confirm('Seal this letter?', {
      message: `It stays locked until ${formatUnlock(unlockAt)}. Until then you will only see its title, and it cannot be edited.`,
      confirmLabel: 'Seal letter',
    })
    if (!ok) return
    const capsule = capsuleStore.create({ title: title.trim() || 'Untitled letter', message, attachments, unlockAt })
    onCreated(capsule.id)
  }

  const attach = async () => {
    const paths = await pickFiles({ uploadDir: '/Documents/Time Capsules' })
    setAttachments((a) => [...a, ...paths.filter((p) => !a.includes(p))])
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center gap-2 text-accent">
          <Hourglass size={18} />
          <span className="text-[0.78rem] font-semibold tracking-[0.15em] uppercase">New future letter</span>
        </div>
        <h2 className="mt-2 text-[1.35rem] font-semibold">Write to your future self</h2>
        <div className="mt-6 grid gap-5">
          <Field label="Title" hint="Visible while locked.">
            <TextInput
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='e.g. "One year from now"'
            />
          </Field>
          <Field label="Message">
            <TextArea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={9}
              placeholder="Dear future me..."
            />
          </Field>
          <Field label="Opens on">
            <div className="flex flex-wrap items-center gap-2">
              <TextInput
                type="date"
                value={date}
                min={addDays(today(), 1)}
                onChange={(e) => setDate(e.target.value)}
                className="w-44"
              />
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDate(preset.date())}
                  className={cn(
                    'h-8 rounded-lg px-3 text-[0.8rem] transition',
                    date === preset.date()
                      ? 'bg-accent text-accent-fg'
                      : 'bg-hover text-muted ring-1 ring-line hover:text-fg',
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {date <= today() && <span className="text-[0.76rem] text-red-400">Pick a date in the future.</span>}
          </Field>
          <Field label="Attachments">
            <AttachmentStrip
              paths={attachments}
              onAdd={() => void attach()}
              onRemove={(path) => setAttachments((a) => a.filter((p) => p !== path))}
            />
          </Field>
        </div>
        <div className="mt-7 flex items-center justify-end gap-2">
          <span className="mr-auto text-[0.74rem] text-faint">Letters are locked by FoxOS, not encrypted.</span>
          {onCancel && <Button onClick={onCancel}>Cancel</Button>}
          <Button variant="primary" disabled={!valid} onClick={() => void seal()}>
            <Lock size={14} /> Seal letter
          </Button>
        </div>
      </div>
    </div>
  )
}

function CapsuleView({ capsule, now, onDelete }: { capsule: TimeCapsule; now: number; onDelete: () => void }) {
  const state = stateOf(capsule, now)

  if (state === 'locked') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-accent/10 text-accent ring-1 ring-accent/30">
          <Lock size={34} />
        </div>
        <div className="mt-5 text-[0.76rem] font-semibold tracking-[0.2em] text-faint uppercase">Locked</div>
        <h2 className="mt-1 text-[1.4rem] font-semibold">{capsule.title}</h2>
        <p className="mt-4 text-[0.88rem] text-muted">This letter will open in</p>
        <div className="mt-1 text-[2.2rem] font-light text-accent tabular-nums">{countdown(capsule.unlockAt, now)}</div>
        <p className="mt-1 text-[0.82rem] text-faint">{formatUnlock(capsule.unlockAt)}</p>
        <p className="mt-6 max-w-sm text-[0.76rem] text-faint">
          Sealed {new Date(capsule.created).toLocaleDateString()}. Letters are locked by FoxOS, not encrypted.
        </p>
        <Button className="mt-6" onClick={onDelete}>
          <Trash2 size={14} /> Delete letter
        </Button>
      </div>
    )
  }

  if (state === 'available') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <div className="flex h-20 w-20 animate-pulse items-center justify-center rounded-3xl bg-accent/20 text-accent ring-1 ring-accent/50">
          <Gift size={34} />
        </div>
        <div className="mt-5 text-[0.76rem] font-semibold tracking-[0.2em] text-accent uppercase">Available</div>
        <h2 className="mt-1 text-[1.4rem] font-semibold">{capsule.title}</h2>
        <p className="mt-2 text-[0.86rem] text-muted">
          Sealed on{' '}
          {new Date(capsule.created).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}.
          It has been waiting for you.
        </p>
        <Button
          variant="primary"
          className="mt-6 h-10 px-5"
          onClick={() => capsuleStore.update(capsule.id, { openedAt: Date.now() })}
        >
          <LockOpen size={15} /> Open letter
        </Button>
      </div>
    )
  }

  return (
    <div className="animate-fade-in min-h-0 flex-1 overflow-y-auto px-8 py-7">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-accent">
            <MailOpen size={16} />
            <span className="text-[0.74rem] font-semibold tracking-[0.15em] uppercase">
              From{' '}
              {new Date(capsule.created).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </span>
          </div>
          <IconButton
            aria-label="Delete letter"
            title="Delete letter"
            onClick={onDelete}
            className="hover:text-red-400"
          >
            <Trash2 size={15} />
          </IconButton>
        </div>
        <h2 className="mt-2 text-[1.5rem] font-semibold">{capsule.title}</h2>
        <div className="animate-slide-up selectable mt-5 rounded-2xl bg-hover/60 p-6 text-[0.95rem] leading-relaxed whitespace-pre-wrap ring-1 ring-line">
          {capsule.message || <span className="text-faint">No message, just attachments.</span>}
        </div>
        {capsule.attachments.length > 0 && (
          <div className="mt-5">
            <AttachmentStrip paths={capsule.attachments} />
          </div>
        )}
        <p className="mt-6 text-[0.74rem] text-faint">Opened {new Date(capsule.openedAt!).toLocaleString()}</p>
      </div>
    </div>
  )
}

export function CapsulesApp({ params }: AppProps) {
  const capsules = useRecords(capsuleStore)
  const loaded = capsuleStore((s) => s.loaded)
  const now = useNow(60_000).getTime()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const active = capsules.find((c) => c.id === activeId) ?? null

  // Only the title is ever exposed in the window title, even for locked capsules.
  useWindowTitle(active ? `${active.title} · Future Letters` : 'Future Letters')

  useEffect(() => {
    if (loaded && typeof params.id === 'string' && capsuleStore.get(params.id)) {
      setActiveId(params.id)
      setCreating(false)
    }
  }, [loaded, params.id])

  const sorted = useMemo(() => {
    const rank: Record<CapsuleState, number> = { available: 0, locked: 1, opened: 2 }
    return [...capsules].sort((a, b) => rank[stateOf(a, now)] - rank[stateOf(b, now)] || a.unlockAt - b.unlockAt)
  }, [capsules, now])

  const remove = async (capsule: TimeCapsule) => {
    const locked = stateOf(capsule, now) === 'locked'
    const ok = await dialogs.confirm(`Delete "${capsule.title}"?`, {
      message: locked
        ? 'This letter has not been opened yet. Deleting it means you will never read it.'
        : 'The letter will be permanently deleted. Attached files stay in Files.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    capsuleStore.remove(capsule.id)
    if (activeId === capsule.id) setActiveId(null)
  }

  const showCreate = creating || (loaded && capsules.length === 0)

  return (
    <div className="flex h-full">
      <ListPane
        narrowHidden={showCreate || !!active}
        header={
          <Button
            variant="primary"
            className="w-full"
            onClick={() => {
              setCreating(true)
              setActiveId(null)
            }}
          >
            <Plus size={14} /> New letter
          </Button>
        }
        footer={`${capsules.length} letter${capsules.length === 1 ? '' : 's'}`}
      >
        {sorted.map((capsule) => {
          const state = stateOf(capsule, now)
          return (
            <ListItem
              key={capsule.id}
              selected={!creating && capsule.id === activeId}
              onClick={() => {
                setActiveId(capsule.id)
                setCreating(false)
              }}
              onContextMenu={contextMenuHandler(() => [
                { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(capsule) },
              ])}
              title={
                <span className="flex items-center gap-1.5">
                  {state === 'locked' ? (
                    <Lock size={13} className="text-faint" />
                  ) : state === 'available' ? (
                    <Gift size={13} className="text-accent" />
                  ) : (
                    <MailOpen size={13} className="text-faint" />
                  )}
                  <span className="truncate">{capsule.title}</span>
                </span>
              }
              meta={
                state === 'locked'
                  ? `Opens ${new Date(capsule.unlockAt).toLocaleDateString()} · in ${countdown(capsule.unlockAt, now)}`
                  : state === 'available'
                    ? 'Available to open'
                    : `Opened ${new Date(capsule.openedAt!).toLocaleDateString()}`
              }
            />
          )
        })}
      </ListPane>

      <div className={cn('flex min-w-0 flex-1 flex-col', !showCreate && !active && '@max-2xl/app:hidden')}>
        {(showCreate || active) && capsules.length > 0 && (
          <div className="hidden shrink-0 border-b border-line px-3 py-1 @max-2xl/app:block">
            <MobileBack
              label="Future Letters"
              onClick={() => {
                setCreating(false)
                setActiveId(null)
              }}
            />
          </div>
        )}
        {showCreate ? (
          <CreateCapsule
            onCreated={(id) => {
              setCreating(false)
              setActiveId(id)
            }}
            onCancel={capsules.length ? () => setCreating(false) : undefined}
          />
        ) : active ? (
          <CapsuleView key={active.id} capsule={active} now={now} onDelete={() => void remove(active)} />
        ) : (
          <EmptyState
            icon={<Hourglass size={30} />}
            title="Choose a letter"
            hint="Or write a new message to your future self."
            action={{ label: 'New letter', onClick: () => setCreating(true) }}
          />
        )}
      </div>
    </div>
  )
}
