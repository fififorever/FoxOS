import { create } from 'zustand'
import { uid } from '@/lib/id'
import { persist, storage } from '../storage'

export type Note = {
  id: string
  title: string
  content: string
  pinned: boolean
  /** Optional link to a project (personal data). Absent on notes created before projects existed. */
  projectId?: string | null
  created: number
  modified: number
}

type NotesState = {
  notes: Note[]
  load: () => Promise<void>
  create: (input?: Partial<Pick<Note, 'title' | 'content' | 'projectId'>>) => Note
  update: (id: string, change: Partial<Pick<Note, 'title' | 'content' | 'pinned' | 'projectId'>>) => void
  remove: (id: string) => void
  replaceAll: (notes: Note[]) => Promise<void>
}

const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** Autosave: edits apply instantly in memory and are persisted shortly after typing stops. */
function schedulePersist(note: Note) {
  clearTimeout(timers.get(note.id))
  timers.set(
    note.id,
    setTimeout(() => {
      timers.delete(note.id)
      void persist.put('notes', [note])
    }, 400),
  )
}

export const useNotes = create<NotesState>((set, get) => ({
  notes: [],
  load: async () => set({ notes: await storage().getAll<Note>('notes') }),
  create: (input = {}) => {
    const now = Date.now()
    const note: Note = {
      id: uid(),
      title: input.title ?? 'Untitled note',
      content: input.content ?? '',
      pinned: false,
      projectId: input.projectId ?? null,
      created: now,
      modified: now,
    }
    set({ notes: [note, ...get().notes] })
    void persist.put('notes', [note])
    return note
  },
  update: (id, change) => {
    let updated: Note | undefined
    set({
      notes: get().notes.map((n) => (n.id === id ? (updated = { ...n, ...change, modified: Date.now() }) : n)),
    })
    if (updated) schedulePersist(updated)
  },
  remove: (id) => {
    clearTimeout(timers.get(id))
    timers.delete(id)
    set({ notes: get().notes.filter((n) => n.id !== id) })
    void persist.delete('notes', [id])
  },
  replaceAll: async (notes) => {
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
    await persist.clear('notes')
    await persist.put('notes', notes)
    set({ notes })
  },
}))

export async function flushNotes(): Promise<void> {
  const pending = Array.from(timers.keys())
  for (const id of pending) clearTimeout(timers.get(id))
  timers.clear()
  await persist.put(
    'notes',
    get().notes.filter((n) => pending.includes(n.id)),
  )
  await persist.flush()
}

function get() {
  return useNotes.getState()
}
