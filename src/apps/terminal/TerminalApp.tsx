import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { AppProps } from '@/os/apps/types'
import { displayPath, HOME } from '@/os/fs/path'
import { useFsVersion, fs } from '@/os/fs/service'
import { kvGet, kvSet } from '@/os/kv'
import { useSettings } from '@/os/settings/store'
import { FOXOS_VERSION } from '@/os/system'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { complete, execute, type Line, type Tone } from './shell'

const HISTORY_KEY = 'terminal.history'

const TONES: Record<Tone, string> = {
  error: 'text-red-400',
  muted: 'text-[#7d8396]',
  accent: 'text-accent',
  dir: 'text-[#6aa7ff] font-medium',
  success: 'text-emerald-400',
}

type Block = { id: number; prompt?: { cwd: string; input: string }; lines: Line[] }

let blockId = 0

export function TerminalApp({ windowId, params }: AppProps) {
  const user = useSettings((s) => s.settings.userName)
  useFsVersion((s) => s.version)
  const [cwd, setCwd] = useState(() => (typeof params.cwd === 'string' && fs.exists(params.cwd) ? params.cwd : HOME))
  const [blocks, setBlocks] = useState<Block[]>(() => [
    { id: blockId++, lines: [[{ text: `FoxOS ${FOXOS_VERSION} shell. Type "help" to get started.`, tone: 'muted' }]] },
  ])
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>(() => kvGet(HISTORY_KEY, []))
  const [cursor, setCursor] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useWindowTitle(`${user}@desktop: ${displayPath(cwd)}`)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [blocks])

  // Remember the working directory with the window session.
  useEffect(() => useWindows.getState().updateParams(windowId, { cwd }), [windowId, cwd])

  const run = async () => {
    const line = input
    setInput('')
    setCursor(null)
    const promptBlock: Block = { id: blockId++, prompt: { cwd, input: line }, lines: [] }
    if (!line.trim()) {
      setBlocks((b) => [...b, promptBlock])
      return
    }
    const nextHistory = [...history.filter((h) => h !== line), line].slice(-200)
    setHistory(nextHistory)
    kvSet(HISTORY_KEY, nextHistory)
    setBusy(true)
    const ctx = { cwd, history: nextHistory, windowId }
    const result = await execute(line, ctx)
    setBusy(false)
    if (result.exit) {
      useWindows.getState().close(windowId)
      return
    }
    setCwd(ctx.cwd)
    setBlocks((b) => (result.clear ? [] : [...b, { ...promptBlock, lines: result.lines }]))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!busy) void run()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (history.length === 0) return
      const next =
        e.key === 'ArrowUp'
          ? cursor === null
            ? history.length - 1
            : Math.max(0, cursor - 1)
          : cursor === null
            ? null
            : cursor + 1
      if (next === null || next >= history.length) {
        setCursor(null)
        setInput('')
      } else {
        setCursor(next)
        setInput(history[next])
      }
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const { value, options } = complete(input, cwd)
      setInput(value)
      if (options.length > 1) {
        setBlocks((b) => [
          ...b,
          { id: blockId++, prompt: { cwd, input }, lines: [[{ text: options.join('  '), tone: 'muted' }]] },
        ])
      }
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault()
      setBlocks([])
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault()
      setBlocks((b) => [...b, { id: blockId++, prompt: { cwd, input: input + '^C' }, lines: [] }])
      setInput('')
    }
  }

  const prompt = (dir: string) => (
    <>
      <span className="text-emerald-400">{user}@desktop</span>
      <span className="text-[#7d8396]">:</span>
      <span className="text-[#6aa7ff]">{displayPath(dir)}</span>
      <span className="text-[#7d8396]">$ </span>
    </>
  )

  return (
    <div
      ref={scrollRef}
      className="h-full overflow-y-auto bg-[#0b0d12]/95 p-3 font-mono text-[0.84rem] leading-[1.45] text-[#d7dae3]"
      onMouseUp={() => !window.getSelection()?.toString() && inputRef.current?.focus()}
    >
      {blocks.map((block) => (
        <div key={block.id} className="selectable">
          {block.prompt && (
            <div className="break-all whitespace-pre-wrap">
              {prompt(block.prompt.cwd)}
              {block.prompt.input}
            </div>
          )}
          {block.lines.map((line, i) => (
            <div key={i} className="min-h-[1.45em] break-words whitespace-pre-wrap">
              {line.map((segment, j) => (
                <span key={j} className={segment.tone ? TONES[segment.tone] : undefined}>
                  {segment.text}
                </span>
              ))}
            </div>
          ))}
        </div>
      ))}
      <div className={cn('flex', busy && 'opacity-50')}>
        <span className="shrink-0 whitespace-pre">{prompt(cwd)}</span>
        <input
          ref={inputRef}
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          spellCheck={false}
          autoComplete="off"
          aria-label="Terminal input"
          className="min-w-0 flex-1 bg-transparent caret-accent outline-none"
        />
      </div>
    </div>
  )
}
