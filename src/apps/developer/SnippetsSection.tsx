import { useEffect, useMemo, useState } from 'react'
import { Code2, Copy, ExternalLink, FileDown, Trash2 } from 'lucide-react'
import type { Snippet } from '@/os/personal/models'
import { useRecords } from '@/os/personal/recordStore'
import { exportMarkdown, logProjectActivity } from '@/os/personal/services'
import { snippetStore } from '@/os/personal/stores'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { Button, EmptyState, IconButton, Select, TextInput } from '@/shell/ui/controls'
import { Field, ListItem, ListPane, SearchField, TagInput } from '@/shell/ui/personal'
import {
  AddButton,
  CodeArea,
  copyCode,
  fencedCode,
  LanguageSelect,
  languageLabel,
  LANGUAGES,
  ProjectLink,
} from './shared'

export function snippetMarkdown(s: Snippet) {
  return [
    `# ${s.title}`,
    '',
    s.description,
    '',
    fencedCode(s.language, s.code),
    '',
    s.tags.length ? `Tags: ${s.tags.map((t) => `#${t}`).join(' ')}` : '',
  ].join('\n')
}

export function SnippetsSection({ focusId }: { focusId?: string }) {
  const snippets = useRecords(snippetStore)
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? null)
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('all')

  useEffect(() => {
    if (focusId) setSelectedId(focusId)
  }, [focusId])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return snippets
      .filter((s) => language === 'all' || languageLabel(s.language) === language)
      .filter((s) => !q || [s.title, s.description, s.code, ...s.tags].join('\n').toLowerCase().includes(q))
      .sort((a, b) => b.modified - a.modified)
  }, [snippets, query, language])

  const selected = snippets.find((s) => s.id === selectedId) ?? null

  const create = () => {
    const snippet = snippetStore.create({ language: 'TypeScript' })
    setSelectedId(snippet.id)
    setQuery('')
  }

  const remove = async (s: Snippet) => {
    if (!(await dialogs.confirm(`Delete "${s.title}"?`, { confirmLabel: 'Delete', danger: true }))) return
    snippetStore.remove(s.id)
    if (selectedId === s.id) setSelectedId(null)
  }

  const exportSnippet = (s: Snippet) => void exportMarkdown('Developer/Snippets', s.title, snippetMarkdown(s))

  const menu = (s: Snippet) =>
    contextMenuHandler(() => [
      { label: 'Open', icon: ExternalLink, action: () => setSelectedId(s.id) },
      { label: 'Copy code', icon: Copy, action: () => copyCode(s.code, 'Snippet') },
      { label: 'Export to Documents', icon: FileDown, action: () => exportSnippet(s) },
      separator,
      { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(s) },
    ])

  return (
    <div className="flex h-full min-w-0 flex-1">
      <ListPane
        header={
          <>
            <div className="flex gap-1.5">
              <SearchField value={query} onChange={setQuery} placeholder="Search snippets" className="flex-1" />
              <AddButton label="New snippet" onClick={create} />
            </div>
            <Select value={language} onChange={(e) => setLanguage(e.target.value)} className="w-full">
              <option value="all">All languages</option>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </Select>
          </>
        }
        footer={`${snippets.length} snippet${snippets.length === 1 ? '' : 's'}`}
      >
        {visible.length === 0 && (
          <div className="px-2 py-6 text-center text-[0.8rem] text-faint">
            {snippets.length ? 'No matching snippets' : 'No snippets yet'}
          </div>
        )}
        {visible.map((s) => (
          <ListItem
            key={s.id}
            selected={s.id === selectedId}
            onClick={() => setSelectedId(s.id)}
            onContextMenu={menu(s)}
            title={s.title || 'Untitled snippet'}
            meta={`${languageLabel(s.language)}${s.description ? ' · ' + s.description : ''}`}
          />
        ))}
      </ListPane>

      {selected ? (
        <div className="min-w-0 flex-1 space-y-4 overflow-y-auto p-6">
          <div className="flex items-center gap-2">
            <TextInput
              value={selected.title}
              onChange={(e) => snippetStore.update(selected.id, { title: e.target.value })}
              placeholder="Title"
              className="h-10 flex-1 text-[1.05rem] font-semibold"
            />
            <Button variant="primary" onClick={() => copyCode(selected.code, 'Snippet')}>
              <Copy size={14} /> Copy
            </Button>
            <IconButton aria-label="Export" title="Export to Documents" onClick={() => exportSnippet(selected)}>
              <FileDown size={15} />
            </IconButton>
            <IconButton aria-label="Delete snippet" title="Delete" onClick={() => void remove(selected)}>
              <Trash2 size={15} />
            </IconButton>
          </div>
          <div className="grid grid-cols-[180px_1fr] gap-4">
            <Field label="Language">
              <LanguageSelect
                value={selected.language}
                onChange={(language) => snippetStore.update(selected.id, { language })}
              />
            </Field>
            <Field label="Description">
              <TextInput
                value={selected.description}
                onChange={(e) => snippetStore.update(selected.id, { description: e.target.value })}
                placeholder="What is this for?"
              />
            </Field>
          </div>
          <Field label="Code">
            <CodeArea
              value={selected.code}
              onChange={(code) => snippetStore.update(selected.id, { code })}
              placeholder="Paste or write the snippet"
              minRows={14}
            />
          </Field>
          <Field label="Tags">
            <TagInput tags={selected.tags} onChange={(tags) => snippetStore.update(selected.id, { tags })} />
          </Field>
          <Field label="Project">
            <ProjectLink
              projectId={selected.projectId}
              onChange={(projectId) => {
                snippetStore.update(selected.id, { projectId })
                logProjectActivity(projectId, `Snippet linked: ${selected.title}`)
              }}
            />
          </Field>
        </div>
      ) : (
        <div className="flex-1">
          <EmptyState
            icon={<Code2 size={30} />}
            title="No snippet selected"
            hint="Keep reusable bits of code, queries and config here."
            action={{ label: 'New snippet', onClick: create }}
          />
        </div>
      )}
    </div>
  )
}
