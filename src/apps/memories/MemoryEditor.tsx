import { useState } from 'react'
import { ArrowLeft, BookOpen, FolderKanban, MapPin, Trash2 } from 'lucide-react'
import type { Memory } from '@/os/personal/models'
import { pickFiles, pickJournalEntries, pickProjects } from '@/os/personal/services'
import { memoryStore } from '@/os/personal/stores'
import { formatDay, relativeDay } from '@/lib/dates'
import { Button, IconButton, TextInput } from '@/shell/ui/controls'
import { AttachmentStrip, Chip, Field, RecordChip, StarRating, TagInput, TextArea } from '@/shell/ui/personal'

/** People are names, so unlike tags they keep their capitalisation. */
function PeopleInput({ people, onChange }: { people: string[]; onChange: (people: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const commit = () => {
    const name = draft.trim()
    if (name && !people.includes(name)) onChange([...people, name])
    setDraft('')
  }
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg bg-input px-2 py-1 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
      {people.map((person) => (
        <Chip key={person} onRemove={() => onChange(people.filter((p) => p !== person))}>
          {person}
        </Chip>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Backspace' && !draft && people.length) onChange(people.slice(0, -1))
        }}
        placeholder={people.length ? '' : 'Who was there?'}
        className="min-w-24 flex-1 bg-transparent text-[0.82rem] outline-none placeholder:text-faint"
      />
    </div>
  )
}

export function MemoryEditor({
  memory,
  onBack,
  onDelete,
}: {
  memory: Memory
  onBack: () => void
  onDelete: () => void
}) {
  const update = (change: Partial<Memory>) => memoryStore.update(memory.id, change)

  const addImages = async () => {
    const paths = await pickFiles({ imagesOnly: true, uploadDir: '/Pictures/Memories', title: 'Add images' })
    if (paths.length) update({ images: [...memory.images, ...paths.filter((p) => !memory.images.includes(p))] })
  }
  const editProjects = async () => {
    const ids = await pickProjects(memory.projectIds)
    if (ids) update({ projectIds: ids })
  }
  const editJournal = async () => {
    const ids = await pickJournalEntries(memory.journalIds)
    if (ids) update({ journalIds: ids })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        <IconButton aria-label="Back to all memories" title="All memories" onClick={onBack}>
          <ArrowLeft size={16} />
        </IconButton>
        <span className="text-[0.8rem] text-faint">{relativeDay(memory.date)}</span>
        <div className="flex-1" />
        <IconButton aria-label="Delete memory" title="Delete memory" onClick={onDelete} className="hover:text-red-400">
          <Trash2 size={15} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6 @max-2xl/app:px-4">
        <div className="mx-auto max-w-3xl">
          <input
            autoFocus={!memory.title}
            value={memory.title}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="What happened?"
            className="w-full bg-transparent text-[1.5rem] font-semibold outline-none placeholder:text-faint"
          />
          <div className="mt-1 text-[0.82rem] text-accent">{formatDay(memory.date)}</div>

          <div className="mt-5">
            <AttachmentStrip
              paths={memory.images}
              onAdd={() => void addImages()}
              addLabel="Add images"
              onRemove={(path) => update({ images: memory.images.filter((p) => p !== path) })}
            />
          </div>

          <TextArea
            value={memory.description}
            onChange={(e) => update({ description: e.target.value })}
            placeholder="Describe the moment, why it mattered, how it felt..."
            rows={6}
            className="mt-5"
          />

          <div className="mt-6 grid grid-cols-2 gap-5 @max-2xl/app:grid-cols-1">
            <Field label="Date">
              <TextInput
                type="date"
                value={memory.date}
                onChange={(e) => e.target.value && update({ date: e.target.value })}
              />
            </Field>
            <Field label="Location">
              <label className="flex h-8 items-center gap-1.5 rounded-lg bg-input px-2.5 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent/60">
                <MapPin size={14} className="text-faint" />
                <input
                  value={memory.location}
                  onChange={(e) => update({ location: e.target.value })}
                  placeholder="Optional"
                  className="min-w-0 flex-1 bg-transparent text-[0.88rem] outline-none placeholder:text-faint"
                />
              </label>
            </Field>
            <Field label="Importance">
              <StarRating value={memory.importance} onChange={(importance) => update({ importance })} />
            </Field>
            <Field label="Tags">
              <TagInput tags={memory.tags} onChange={(tags) => update({ tags })} />
            </Field>
            <Field label="People" className="col-span-2 @max-2xl/app:col-span-1">
              <PeopleInput people={memory.people} onChange={(people) => update({ people })} />
            </Field>
            <Field label="Related projects" className="col-span-2 @max-2xl/app:col-span-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {memory.projectIds.map((id) => (
                  <RecordChip
                    key={id}
                    refTo={{ kind: 'project', id }}
                    onRemove={() => update({ projectIds: memory.projectIds.filter((p) => p !== id) })}
                  />
                ))}
                <Button onClick={() => void editProjects()}>
                  <FolderKanban size={14} /> {memory.projectIds.length ? 'Edit' : 'Link projects'}
                </Button>
              </div>
            </Field>
            <Field label="Related journal entries" className="col-span-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {memory.journalIds.map((id) => (
                  <RecordChip
                    key={id}
                    refTo={{ kind: 'journal', id }}
                    onRemove={() => update({ journalIds: memory.journalIds.filter((j) => j !== id) })}
                  />
                ))}
                <Button onClick={() => void editJournal()}>
                  <BookOpen size={14} /> {memory.journalIds.length ? 'Edit' : 'Link entries'}
                </Button>
              </div>
            </Field>
          </div>
        </div>
      </div>
    </div>
  )
}
