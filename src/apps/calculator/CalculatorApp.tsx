import { useEffect, useRef, useState } from 'react'
import { Delete, History, Trash2 } from 'lucide-react'
import { kvGet, kvSet } from '@/os/kv'
import { CALC_HISTORY_KEY } from './keys'
import { useIsFocusedWindow } from '@/os/windows/context'
import { cn } from '@/lib/format'
import { IconButton } from '@/shell/ui/controls'
import { evaluate, formatNumber } from './evaluate'

type HistoryItem = { expression: string; result: string }

const KEYS: { label: string; value: string; kind?: 'op' | 'fn' | 'eq' }[] = [
  { label: 'C', value: 'clear', kind: 'fn' },
  { label: '( )', value: 'paren', kind: 'fn' },
  { label: '%', value: '%', kind: 'fn' },
  { label: '÷', value: '÷', kind: 'op' },
  { label: '7', value: '7' },
  { label: '8', value: '8' },
  { label: '9', value: '9' },
  { label: '×', value: '×', kind: 'op' },
  { label: '4', value: '4' },
  { label: '5', value: '5' },
  { label: '6', value: '6' },
  { label: '−', value: '-', kind: 'op' },
  { label: '1', value: '1' },
  { label: '2', value: '2' },
  { label: '3', value: '3' },
  { label: '+', value: '+', kind: 'op' },
  { label: '±', value: 'negate', kind: 'fn' },
  { label: '0', value: '0' },
  { label: '.', value: '.' },
  { label: '=', value: '=', kind: 'eq' },
]

const OPERATORS = ['+', '-', '×', '÷']

export function CalculatorApp() {
  const [expression, setExpression] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>(() => kvGet(CALC_HISTORY_KEY, []))
  const [showHistory, setShowHistory] = useState(false)
  const focused = useIsFocusedWindow()
  const state = useRef({ expression, result })
  state.current = { expression, result }

  const preview = (() => {
    if (!expression || OPERATORS.includes(expression.slice(-1))) return null
    try {
      return formatNumber(evaluate(expression))
    } catch {
      return null
    }
  })()

  const press = (value: string) => {
    setError(null)
    const { expression: expr, result: res } = state.current
    // Typing after a result starts fresh, unless it's an operator (continue from the result).
    const base = res !== null ? (OPERATORS.includes(value) || value === '%' ? res : '') : expr
    if (res !== null) setResult(null)

    switch (value) {
      case 'clear':
        setExpression('')
        setResult(null)
        return
      case 'backspace':
        setExpression(base.slice(0, -1))
        return
      case 'paren': {
        const open = (base.match(/\(/g) ?? []).length - (base.match(/\)/g) ?? []).length
        const last = base.slice(-1)
        setExpression(base + (open > 0 && /[\d)%]/.test(last) ? ')' : /[\d)%]/.test(last) ? '×(' : '('))
        return
      }
      case 'negate': {
        const match = /(-?)([\d.]+%?)$/.exec(base)
        if (!match) return setExpression(base + '-')
        const start = base.length - match[0].length
        const prevChar = base[start - 1]
        // Only treat the minus as a sign when it isn't a binary operator.
        if (match[1] && (start === 0 || /[+\-×÷(]/.test(prevChar))) setExpression(base.slice(0, start) + match[2])
        else setExpression(base.slice(0, start + match[1].length) + '-' + match[2])
        return
      }
      case '=': {
        if (!base) return
        try {
          const value = formatNumber(evaluate(base))
          setResult(value)
          const next = [{ expression: base, result: value }, ...history].slice(0, 50)
          setHistory(next)
          kvSet(CALC_HISTORY_KEY, next)
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Error')
        }
        return
      }
      default: {
        if (OPERATORS.includes(value)) {
          if (!base) return value === '-' ? setExpression('-') : undefined
          // Replace a trailing operator instead of stacking them.
          setExpression(OPERATORS.includes(base.slice(-1)) ? base.slice(0, -1) + value : base + value)
          return
        }
        if (value === '.') {
          const current = /[\d.]*$/.exec(base)?.[0] ?? ''
          if (current.includes('.')) return
          setExpression(base + (current ? '.' : '0.'))
          return
        }
        setExpression(base + value)
      }
    }
  }

  useEffect(() => {
    if (!focused) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      const map: Record<string, string> = {
        '*': '×',
        '/': '÷',
        Enter: '=',
        '=': '=',
        Backspace: 'backspace',
        Escape: 'clear',
        Delete: 'clear',
        ',': '.',
      }
      const key = map[e.key] ?? e.key
      if (/^[\d.+\-×÷%=]$/.test(key) || key === 'backspace' || key === 'clear') {
        e.preventDefault()
        press(key)
      } else if (e.key === '(' || e.key === ')') {
        e.preventDefault()
        setExpression((x) => x + e.key)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col p-3">
        <div className="flex items-center justify-end gap-1">
          <IconButton aria-label="Backspace" title="Backspace" onClick={() => press('backspace')}>
            <Delete size={15} />
          </IconButton>
          <IconButton
            aria-label="History"
            title="History"
            active={showHistory}
            onClick={() => setShowHistory(!showHistory)}
          >
            <History size={15} />
          </IconButton>
        </div>
        <div className="selectable flex flex-col items-end justify-end px-2 pt-2 pb-4">
          <div className="min-h-6 w-full truncate text-right font-mono text-[0.95rem] text-muted">
            {result !== null ? `${expression} =` : expression || ' '}
          </div>
          <div
            className={cn(
              'w-full truncate text-right text-[2.4rem] leading-tight font-light tabular-nums',
              error && 'text-[1.3rem] text-red-400',
            )}
          >
            {error ?? result ?? (preview && expression ? preview : expression || '0')}
          </div>
        </div>
        <div className="grid flex-1 grid-cols-4 gap-1.5">
          {KEYS.map((key) => (
            <button
              key={key.label}
              type="button"
              onClick={() => press(key.value)}
              className={cn(
                'rounded-xl text-[1.1rem] font-medium transition active:scale-95',
                key.kind === 'eq'
                  ? 'bg-accent text-accent-fg hover:brightness-110'
                  : key.kind === 'op'
                    ? 'bg-hover text-accent hover:bg-line-strong'
                    : key.kind === 'fn'
                      ? 'bg-hover text-muted hover:bg-line-strong'
                      : 'bg-input hover:bg-hover',
              )}
            >
              {key.label}
            </button>
          ))}
        </div>
      </div>
      {showHistory && (
        <aside className="flex w-52 flex-col border-l border-line bg-sidebar">
          <div className="flex items-center justify-between px-3 py-2">
            <span className="text-[0.78rem] font-semibold text-muted">History</span>
            <IconButton
              aria-label="Clear history"
              title="Clear history"
              disabled={history.length === 0}
              onClick={() => {
                setHistory([])
                kvSet(CALC_HISTORY_KEY, [])
              }}
            >
              <Trash2 size={13} />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
            {history.length === 0 && (
              <div className="px-2 py-4 text-center text-[0.78rem] text-faint">No calculations yet</div>
            )}
            {history.map((item, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setExpression(item.expression)
                  setResult(null)
                }}
                className="block w-full rounded-lg px-2 py-1.5 text-right hover:bg-hover"
              >
                <div className="truncate font-mono text-[0.74rem] text-faint">{item.expression}</div>
                <div className="truncate text-[0.95rem] tabular-nums">{item.result}</div>
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  )
}
