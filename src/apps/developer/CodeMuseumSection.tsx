import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Copy, ExternalLink, Landmark, Trash2 } from 'lucide-react'
import type { CodeMuseumEntry } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { logProjectActivity } from '@/os/personal/services'
import { codeMuseumStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { formatDay } from '@/lib/dates'
import { Button, EmptyState, IconButton, TextInput } from '@/shell/ui/controls'
import { Chip, Field, SearchField, TagInput, TextArea } from '@/shell/ui/personal'
import { AddButton, CodeArea, copyCode, LanguageSelect, languageLabel, ProjectLink } from './shared'

function CodeFrame({ code, lines = 8 }: { code: string; lines?: number }) {
  const preview = code.split('\n').slice(0, lines).join('\n')
  return (
    <pre
      className="overflow-hidden rounded-md bg-[#0b0d12] p-3 font-mono text-[0.72rem] leading-relaxed text-[#c9ccd6] ring-1 ring-black/40"
      style={{ height: `${lines * 1.6 + 1.6}em` }}
    >
      {preview || <span className="text-[#5c6070]">No code yet</span>}
    </pre>
  )
}

export function CodeMuseumSection({ focusId }: { focusId?: string }) {
  const entries = useRecords(codeMuseumStore)
  const [openId, setOpenId] = useState<string | null>(focusId ?? null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (focusId) setOpenId(focusId)
  }, [focusId])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries
      .filter(
        (e) =>
          !q ||
          [e.title, e.description, e.whyInteresting, e.code, e.language, ...e.tags]
            .join('\n')
            .toLowerCase()
            .includes(q),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)
  }, [entries, query])

  const create = () => setOpenId(codeMuseumStore.create({ language: 'TypeScript' }).id)

  const remove = async (e: CodeMuseumEntry) => {
    if (
      !(await dialogs.confirm(`Remove "${e.title}" from the Code Collections?`, {
        confirmLabel: 'Remove',
        danger: true,
      }))
    )
      return
    codeMuseumStore.remove(e.id)
    if (openId === e.id) setOpenId(null)
  }

  const menu = (e: CodeMuseumEntry) =>
    contextMenuHandler(() => [
      { label: 'Open', icon: ExternalLink, action: () => setOpenId(e.id) },
      { label: 'Copy code', icon: Copy, action: () => copyCode(e.code) },
      separator,
      { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(e) },
    ])

  const open = entries.find((e) => e.id === openId)
  if (open) return <MuseumPiece entry={open} onBack={() => setOpenId(null)} onDelete={() => void remove(open)} />

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <div className="mr-auto">
          <div className="text-[0.95rem] font-semibold">Code Collections</div>
          <div className="text-[0.74rem] text-faint">Code worth preserving, with the story of why.</div>
        </div>
        <SearchField value={query} onChange={setQuery} placeholder="Search code collections" className="w-56" />
        <AddButton label="New exhibit" onClick={create} />
      </div>
      {entries.length === 0 ? (
        <EmptyState
          icon={<Landmark size={30} />}
          title="The Code Collections is empty"
          hint="Preserve a clever function, a first program or a hack you are proud of."
          action={{ label: 'Add a piece', onClick: create }}
        />
      ) : visible.length === 0 ? (
        <EmptyState icon={<Landmark size={30} />} title="No matching pieces" />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(280px,1fr))] content-start gap-4 overflow-y-auto p-4">
          {visible.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setOpenId(e.id)}
              onContextMenu={menu(e)}
              className="group rounded-xl bg-gradient-to-b from-[#3a2f22]/40 to-transparent p-3 text-left ring-1 ring-line transition hover:ring-accent/60"
            >
              <div className="rounded-lg bg-[#1a1712] p-2 shadow-inner ring-1 ring-[#a3814f]/30">
                <CodeFrame code={e.code} />
              </div>
              <div className="mx-auto mt-3 w-[88%] rounded-md bg-[#d9c7a3]/90 px-3 py-2 text-center text-[#2b2318] shadow">
                <div className="truncate text-[0.84rem] font-semibold">{e.title || 'Untitled piece'}</div>
                <div className="text-[0.7rem] opacity-75">
                  {languageLabel(e.language)} · {formatDay(e.date, { month: 'short', year: 'numeric' })}
                </div>
                {e.whyInteresting && (
                  <div className="mt-1 line-clamp-2 text-[0.72rem] italic opacity-80">{e.whyInteresting}</div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MuseumPiece({
  entry,
  onBack,
  onDelete,
}: {
  entry: CodeMuseumEntry
  onBack: () => void
  onDelete: () => void
}) {
  const update = (change: Partial<CodeMuseumEntry>) => codeMuseumStore.update(entry.id, change)
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <IconButton aria-label="Back to collections" title="Back" onClick={onBack}>
          <ArrowLeft size={16} />
        </IconButton>
        <span className="mr-auto text-[0.82rem] text-muted">Code Collections</span>
        <Button onClick={() => copyCode(entry.code)}>
          <Copy size={14} /> Copy
        </Button>
        <IconButton aria-label="Delete piece" title="Delete" onClick={onDelete}>
          <Trash2 size={15} />
        </IconButton>
      </div>
      <div className="mx-auto max-w-3xl space-y-4 p-6">
        <TextInput
          value={entry.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder="Title"
          className="h-10 text-[1.1rem] font-semibold"
        />
        <div className="flex flex-wrap gap-2">
          <Chip>{languageLabel(entry.language)}</Chip>
          {entry.tags.map((t) => (
            <Chip key={t}>#{t}</Chip>
          ))}
        </div>
        <Field label="Code">
          <CodeArea value={entry.code} onChange={(code) => update({ code })} minRows={16} />
        </Field>
        <Field label="Why it is interesting">
          <TextArea
            rows={3}
            value={entry.whyInteresting}
            onChange={(e) => update({ whyInteresting: e.target.value })}
            placeholder="What makes this worth keeping?"
          />
        </Field>
        <Field label="Description">
          <TextArea
            rows={3}
            value={entry.description}
            onChange={(e) => update({ description: e.target.value })}
            placeholder="Context: what it does, where it came from"
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Language">
            <LanguageSelect value={entry.language} onChange={(language) => update({ language })} />
          </Field>
          <Field label="Date">
            <TextInput
              type="date"
              value={entry.date}
              onChange={(e) => e.target.value && update({ date: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Tags">
          <TagInput tags={entry.tags} onChange={(tags) => update({ tags })} />
        </Field>
        <Field label="Project">
          <ProjectLink
            projectId={entry.projectId}
            onChange={(projectId) => {
              update({ projectId })
              logProjectActivity(projectId, `Code Collections: ${entry.title}`)
            }}
          />
        </Field>
      </div>
    </div>
  )
}
