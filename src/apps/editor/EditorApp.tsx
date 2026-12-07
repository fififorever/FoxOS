import { useEffect, useRef, useState } from 'react'
import { FilePlus, FolderOpen, Save, WrapText } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { attempt } from '@/os/fs/actions'
import { basename, dirname, joinPath, resolvePath } from '@/os/fs/path'
import { fs } from '@/os/fs/service'
import { kvGet, kvSet } from '@/os/kv'
import { launchApp } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { setCloseGuard, useWindows } from '@/os/windows/store'
import { IconButton } from '@/shell/ui/controls'

export function EditorApp({ windowId, params }: AppProps) {
  const [path, setPath] = useState<string | null>(typeof params.path === 'string' ? params.path : null)
  const [text, setText] = useState(() => (path && fs.exists(path) ? fs.readSync(path) : ''))
  const [saved, setSaved] = useState(text)
  const [wrap, setWrap] = useState(() => kvGet('editor.wrap', true))
  const [cursor, setCursor] = useState({ line: 1, col: 1 })
  const ref = useRef<HTMLTextAreaElement>(null)
  const dirty = text !== saved

  useWindowTitle(`${dirty ? '• ' : ''}${path ? basename(path) : 'Untitled'} · Text Editor`)

  // Opening another file into this window from elsewhere.
  useEffect(() => {
    if (typeof params.path === 'string' && params.path !== path && fs.exists(params.path)) {
      const content = fs.readSync(params.path)
      setPath(params.path)
      setText(content)
      setSaved(content)
    }
  }, [params.path])

  useEffect(() => {
    setCloseGuard(
      windowId,
      dirty
        ? () =>
            dialogs.confirm('Discard unsaved changes?', {
              message: `Changes to "${path ? basename(path) : 'Untitled'}" will be lost.`,
              confirmLabel: 'Discard',
              danger: true,
            })
        : null,
    )
    return () => setCloseGuard(windowId, null)
  }, [windowId, dirty, path])

  const saveAs = async () => {
    const suggestion = path ?? joinPath('/Documents', fs.uniqueName('/Documents', 'Untitled.txt'))
    const input = await dialogs.prompt('Save as', {
      message: 'Path inside FoxOS, e.g. ~/Documents/notes.txt',
      defaultValue: suggestion,
      confirmLabel: 'Save',
    })
    if (!input) return false
    const target = resolvePath(input, path ? dirname(path) : '/Documents')
    if (fs.exists(target) && target !== path) {
      const ok = await dialogs.confirm(`Replace "${basename(target)}"?`, {
        message: 'A file with that name already exists.',
        confirmLabel: 'Replace',
        danger: true,
      })
      if (!ok) return false
    }
    return write(target)
  }

  const write = async (target: string): Promise<boolean> => {
    const ok = await attempt(async () => {
      await fs.write(target, text)
      return true
    })
    if (!ok) return false
    setPath(target)
    setSaved(text)
    useWindows.getState().updateParams(windowId, { path: target })
    notify({ title: 'Saved', message: target, icon: 'editor', duration: 1800 })
    return true
  }

  const save = () => (path ? write(path) : saveAs())

  const updateCursor = () => {
    const el = ref.current
    if (!el) return
    const before = el.value.slice(0, el.selectionStart)
    const lines = before.split('\n')
    setCursor({ line: lines.length, col: lines[lines.length - 1].length + 1 })
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-0.5 border-b border-line px-2 py-1.5">
        <IconButton aria-label="New" title="New window" onClick={() => launchApp('editor')}>
          <FilePlus size={15} />
        </IconButton>
        <IconButton
          aria-label="Show in Files"
          title="Show in Files"
          disabled={!path}
          onClick={() => path && launchApp('files', { path: dirname(path) })}
        >
          <FolderOpen size={15} />
        </IconButton>
        <IconButton aria-label="Save" title="Save (Ctrl+S)" onClick={() => void save()}>
          <Save size={15} />
        </IconButton>
        <button
          type="button"
          onClick={() => void saveAs()}
          className="rounded-md px-2 py-1 text-[0.8rem] text-muted hover:bg-hover hover:text-fg"
        >
          Save as…
        </button>
        <div className="flex-1" />
        <IconButton
          aria-label="Word wrap"
          title="Word wrap"
          active={wrap}
          onClick={() => {
            setWrap(!wrap)
            kvSet('editor.wrap', !wrap)
          }}
        >
          <WrapText size={15} />
        </IconButton>
      </div>
      <textarea
        ref={ref}
        value={text}
        spellCheck={false}
        wrap={wrap ? 'soft' : 'off'}
        onChange={(e) => {
          setText(e.target.value)
          updateCursor()
        }}
        onSelect={updateCursor}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault()
            if (e.shiftKey) void saveAs()
            else void save()
          } else if (e.key === 'Tab') {
            e.preventDefault()
            const el = e.currentTarget
            const { selectionStart: s, selectionEnd: end } = el
            setText(text.slice(0, s) + '  ' + text.slice(end))
            requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2))
          }
        }}
        className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[0.86rem] leading-relaxed outline-none"
      />
      <div className="flex h-7 items-center justify-between border-t border-line px-3 text-[0.74rem] text-faint">
        <span className="truncate">{path ?? 'Not saved yet'}</span>
        <span className="flex gap-4 tabular-nums">
          <span>
            Ln {cursor.line}, Col {cursor.col}
          </span>
          <span>{text.length} chars</span>
          <span>{dirty ? 'Modified' : 'Saved'}</span>
        </span>
      </div>
    </div>
  )
}
