import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  BookHeart,
  CalendarRange,
  Ghost,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  ShieldCheck,
  Timer,
} from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { kvGet, kvSet } from '@/os/kv'
import type { RecordRef } from '@/os/personal/links'
import type { RecapFacts } from '@/os/personal/stats'
import { answerFoxLocally } from '@/os/ai/localAssistant'
import { recapNarrative, recapRefs } from '@/os/ai/localContent'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { uid } from '@/lib/id'
import { renderMarkdown } from '@/lib/markdown'
import { FoxLogo } from '@/shell/FoxLogo'
import { Button } from '@/shell/ui/controls'
import { RecordChip } from '@/shell/ui/personal'

type ChatMessage = {
  id: string
  role: 'user' | 'fox'
  text: string
  refs: RecordRef[]
  error?: boolean
  /** Weekly recap facts, so the recap can be rewritten as a narrative on request. */
  recap?: RecapFacts
}

type Conversation = { messages: ChatMessage[] }

const CONVERSATION_KEY = 'fox.conversation'
const MAX_SAVED_MESSAGES = 60

// ---- App ------------------------------------------------------------------------

const QUICK_ACTIONS = [
  { label: 'Weekly recap', icon: CalendarRange },
  { label: "What haven't I touched?", icon: Timer },
  { label: 'Abandoned projects', icon: Ghost },
  { label: 'Recent ideas', icon: Lightbulb },
  { label: 'On this day', icon: BookHeart },
]

const SUGGESTIONS = [
  'What was I working on last week?',
  'What have I written about FoxOS?',
  'What happened in September?',
  'Find my notes about Prisma',
]

export function FoxApp({ windowId, params }: AppProps) {
  const [conversation, setConversation] = useState<Conversation>(() =>
    kvGet<Conversation>(CONVERSATION_KEY, { messages: [] }),
  )
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  useEffect(
    () => void scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }),
    [conversation.messages.length, busy],
  )

  const save = (next: Conversation) => {
    const trimmed = { messages: next.messages.slice(-MAX_SAVED_MESSAGES) }
    setConversation(trimmed)
    kvSet(CONVERSATION_KEY, trimmed)
  }

  const append = (base: Conversation, ...messages: ChatMessage[]) => {
    const next = { messages: [...base.messages, ...messages] }
    save(next)
    return next
  }

  const message = (role: ChatMessage['role'], partial: Partial<ChatMessage>): ChatMessage => ({
    id: uid(),
    role,
    text: '',
    refs: [],
    ...partial,
  })

  const ask = async (question: string) => {
    const text = question.trim()
    if (!text || inFlight.current) return
    inFlight.current = true
    setBusy('Preparing an answer...')
    setInput('')
    const base = append(conversation, message('user', { text }))
    try {
      append(base, message('fox', await answerFoxLocally(text)))
    } catch (error) {
      append(base, message('fox', { text: error instanceof Error ? error.message : String(error), error: true }))
    } finally {
      inFlight.current = false
      setBusy(null)
    }
  }

  // Opened from the companion's weekly recap notification; wait for an active answer.
  useEffect(() => {
    if (params.view !== 'recap' || busy) return
    useWindows.getState().updateParams(windowId, { view: undefined })
    void ask('Weekly recap')
  }, [params.view, busy])

  const narrate = (facts: RecapFacts) => {
    if (inFlight.current) return
    try {
      append(conversation, message('fox', { text: recapNarrative(facts), refs: recapRefs(facts) }))
    } catch (error) {
      append(
        conversation,
        message('fox', { text: error instanceof Error ? error.message : String(error), error: true }),
      )
    }
  }

  const empty = conversation.messages.length === 0

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/15 text-accent">
          <FoxLogo size={18} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[0.9rem] font-semibold">Fox</div>
          <div className="flex items-center gap-1 truncate text-[0.72rem] text-faint">
            <ShieldCheck size={11} /> Built-in recaps and search
          </div>
        </div>
        <Button
          variant="ghost"
          onClick={() => save({ messages: [] })}
          disabled={empty || !!busy}
          title="Start a new conversation"
        >
          <MessageSquarePlus size={14} /> New
        </Button>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {empty && (
          <div className="mx-auto flex max-w-lg flex-col items-center pt-6 text-center">
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
              <FoxLogo size={30} />
            </span>
            <h2 className="text-[1.1rem] font-semibold">Ask Fox about your workspace</h2>
            <p className="mt-1 text-[0.84rem] text-muted">
              I can look through your projects, journal, ideas, memories and notes. I only know what you've stored here.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!!busy}
                  onClick={() => void ask(s)}
                  className="rounded-full bg-hover px-3 py-1.5 text-[0.8rem] text-muted ring-1 ring-line hover:text-fg disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mx-auto max-w-2xl space-y-4">
          {conversation.messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="flex justify-end">
                <div className="selectable max-w-[80%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-[0.88rem] whitespace-pre-wrap text-accent-fg">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="flex gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
                  <FoxLogo size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={cn('fx-prose selectable text-[0.88rem] leading-relaxed', m.error && 'text-red-400')}
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }}
                  />
                  {m.refs.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.refs.slice(0, 12).map((ref) => (
                        <RecordChip key={`${ref.kind}:${ref.id}`} refTo={ref} />
                      ))}
                    </div>
                  )}
                  {m.recap && (
                    <Button className="mt-2" disabled={!!busy} onClick={() => narrate(m.recap!)}>
                      <CalendarRange size={13} /> Write a short recap
                    </Button>
                  )}
                </div>
              </div>
            ),
          )}
          {busy && (
            <div className="flex items-center gap-2 pl-9 text-[0.8rem] text-faint">
              <Loader2 size={14} className="animate-spin" /> {busy}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-line px-4 py-3">
        <div className="mx-auto max-w-2xl">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.label}
                type="button"
                disabled={!!busy}
                onClick={() => void ask(action.label)}
                className="flex items-center gap-1.5 rounded-full bg-hover px-2.5 py-1 text-[0.76rem] text-muted ring-1 ring-line hover:text-fg disabled:opacity-40"
              >
                <action.icon size={12} /> {action.label}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void ask(input)
            }}
            className="flex items-end gap-2 rounded-2xl bg-input p-1.5 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60"
          >
            <textarea
              autoFocus
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void ask(input)
                }
              }}
              placeholder="Ask about your week, projects, or saved records..."
              className="max-h-32 min-h-8 flex-1 resize-none bg-transparent px-2 py-1.5 text-[0.88rem] outline-none placeholder:text-faint"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={!input.trim() || !!busy}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-accent-fg disabled:opacity-40"
            >
              <ArrowUp size={16} />
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
