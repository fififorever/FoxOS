import { useState } from 'react'
import { renderMarkdown } from '@/lib/markdown'
import type { WidgetProps } from '../types'
import type { NotesOptions } from '.'

export function NotesWidget({ options, setOptions, editing }: WidgetProps<NotesOptions>) {
  const [draft, setDraft] = useState<string | null>(null)

  if (draft !== null && !editing) {
    return (
      <textarea
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setOptions({ text: draft })
          setDraft(null)
        }}
        onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
        className="selectable h-full w-full resize-none bg-transparent p-3 font-mono text-[0.8rem] text-fg outline-none"
      />
    )
  }
  return (
    <div
      className="fx-prose selectable h-full overflow-auto p-3 text-[0.84rem]"
      title="Double-click to edit"
      onDoubleClick={() => setDraft(options.text)}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(options.text) || '<p style="opacity:.5">Empty note</p>' }}
    />
  )
}
