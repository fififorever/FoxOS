import type { KeyboardEvent } from 'react'
import { Link2, Plus } from 'lucide-react'
import type { DevNoteCategory } from '@/os/personal/models'
import { pickProject } from '@/os/personal/services'
import { projectStore } from '@/os/personal/stores'
import { useRecords } from '@/os/personal/recordStore'
import { notify } from '@/os/notifications/store'
import { cn } from '@/lib/format'
import { RecordChip } from '@/shell/ui/personal'
import { Select } from '@/shell/ui/controls'

export const LANGUAGES = [
  'TypeScript',
  'JavaScript',
  'SQL',
  'PowerShell',
  'Bash',
  'Python',
  'JSON',
  'YAML',
  'CSS',
  'HTML',
  'Config',
  'Other',
]

/** Records created before languages were capitalized may store lowercase ids. */
export function languageLabel(language: string): string {
  return LANGUAGES.find((l) => l.toLowerCase() === language.toLowerCase()) ?? (language || 'Other')
}

export function LanguageSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Select value={languageLabel(value)} onChange={(e) => onChange(e.target.value)}>
      {LANGUAGES.map((l) => (
        <option key={l} value={l}>
          {l}
        </option>
      ))}
    </Select>
  )
}

/** Monospace code area where Tab inserts two spaces instead of moving focus. */
export function CodeArea({
  value,
  onChange,
  placeholder,
  minRows = 12,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  minRows?: number
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab') return
    e.preventDefault()
    const el = e.currentTarget
    const { selectionStart: start, selectionEnd: end } = el
    onChange(value.slice(0, start) + '  ' + value.slice(end))
    requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2))
  }
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      spellCheck={false}
      placeholder={placeholder}
      rows={minRows}
      className="w-full resize-y rounded-lg bg-[#0b0d12] px-3 py-2.5 font-mono text-[0.82rem] leading-relaxed text-[#d7dae3] ring-1 ring-line outline-none placeholder:text-[#5c6070] focus:ring-2 focus:ring-accent/60"
    />
  )
}

export function copyCode(code: string, what = 'Code') {
  void navigator.clipboard.writeText(code).then(
    () => notify({ title: 'Copied', message: `${what} copied to the clipboard.`, icon: 'developer', duration: 1800 }),
    () =>
      notify({
        title: 'Could not copy',
        message: 'The browser blocked clipboard access.',
        icon: 'developer',
        tone: 'error',
      }),
  )
}

/** Shows the linked project (click to open) or a button to link one. */
export function ProjectLink({
  projectId,
  onChange,
}: {
  projectId: string | null
  onChange: (projectId: string | null) => void
}) {
  useRecords(projectStore)
  const choose = async () => {
    const picked = await pickProject({ current: projectId, allowNone: true })
    if (picked !== undefined) onChange(picked)
  }
  if (projectId && projectStore.get(projectId)) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <RecordChip refTo={{ kind: 'project', id: projectId }} onRemove={() => onChange(null)} />
        <button type="button" onClick={() => void choose()} className="text-[0.78rem] text-muted hover:text-fg">
          Change
        </button>
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={() => void choose()}
      className="flex h-8 w-fit items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-2.5 text-[0.8rem] text-muted hover:border-accent hover:text-fg"
    >
      <Link2 size={13} /> Link to project
    </button>
  )
}

export const CATEGORY_STYLES: Record<DevNoteCategory, { label: string; className: string }> = {
  bug: { label: 'Bug', className: 'bg-red-500/15 text-red-400 ring-red-500/30' },
  fix: { label: 'Fix', className: 'bg-emerald-500/15 text-emerald-400 ring-emerald-500/30' },
  discovery: { label: 'Discovery', className: 'bg-sky-500/15 text-sky-400 ring-sky-500/30' },
  decision: { label: 'Decision', className: 'bg-amber-500/15 text-amber-400 ring-amber-500/30' },
  reasoning: { label: 'Reasoning', className: 'bg-violet-500/15 text-violet-400 ring-violet-500/30' },
}

export function CategoryPill({
  category,
  onClick,
  active,
}: {
  category: DevNoteCategory
  onClick?: () => void
  active?: boolean
}) {
  const style = CATEGORY_STYLES[category]
  return (
    <span
      onClick={onClick}
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 text-[0.7rem] font-medium ring-1',
        style.className,
        onClick && 'cursor-pointer',
        active === false && 'opacity-40 hover:opacity-80',
      )}
    >
      {style.label}
    </span>
  )
}

export function fencedCode(language: string, code: string) {
  return '```' + languageLabel(language).toLowerCase() + '\n' + code + '\n```'
}

/** Accent "+" button used at the top of list panes. */
export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg transition hover:brightness-110"
    >
      <Plus size={16} />
    </button>
  )
}
