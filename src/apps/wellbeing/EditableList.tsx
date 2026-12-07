import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import { dialogs } from '@/os/ui/dialogs'
import { Button, IconButton, TextInput } from '@/shell/ui/controls'
import { Field, TextArea } from '@/shell/ui/personal'

/** Field definitions for an inline add/edit form. */
export type FormField = {
  key: string
  label: string
  placeholder: string
  required?: boolean
  multiline?: boolean
  maxLength: number
  type?: string
}

type Item = { id: string; sortOrder: number } & Record<string, unknown>

export function InlineForm({
  fields,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  fields: FormField[]
  initial: Record<string, string>
  submitLabel: string
  onSubmit: (values: Record<string, string>) => void
  onCancel: () => void
}) {
  const [values, setValues] = useState(initial)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (fields.some((f) => f.required && !values[f.key]?.trim())) return
    onSubmit(Object.fromEntries(fields.map((f) => [f.key, (values[f.key] ?? '').trim()])))
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-input p-3 ring-1 ring-line">
      {fields.map((f) => (
        <Field key={f.key} label={f.label}>
          {f.multiline ? (
            <TextArea
              rows={3}
              maxLength={f.maxLength}
              value={values[f.key] ?? ''}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              placeholder={f.placeholder}
            />
          ) : (
            <TextInput
              autoFocus={f === fields[0]}
              required={f.required}
              type={f.type ?? 'text'}
              maxLength={f.maxLength}
              value={values[f.key] ?? ''}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              placeholder={f.placeholder}
            />
          )}
        </Field>
      ))}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" className="flex-1">
          {submitLabel}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/**
 * A sorted list with inline add, edit, delete and up/down reordering. Shared by the
 * coping strategies and crisis contacts, which behave the same way.
 */
export function EditableList<T extends Item>({
  items,
  fields,
  addLabel,
  saveLabel,
  emptyText,
  deleteTitle,
  renderItem,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
}: {
  items: T[]
  fields: FormField[]
  addLabel: string
  saveLabel: string
  emptyText: string
  deleteTitle: (item: T) => string
  renderItem: (item: T) => ReactNode
  onCreate: (values: Record<string, string>) => void
  onUpdate: (item: T, values: Record<string, string>) => void
  onDelete: (item: T) => void
  onReorder: (ordered: T[]) => void
}) {
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const sorted = [...items].sort(
    (a, b) => a.sortOrder - b.sortOrder || String(a.created).localeCompare(String(b.created)),
  )

  const move = (index: number, delta: number) => {
    const next = [...sorted]
    const [item] = next.splice(index, 1)
    next.splice(index + delta, 0, item)
    onReorder(next)
  }

  const remove = async (item: T) => {
    if (await dialogs.confirm(deleteTitle(item), { confirmLabel: 'Delete', danger: true })) onDelete(item)
  }

  return (
    <div>
      {sorted.length === 0 && !adding && <p className="mb-3 text-[0.82rem] text-faint">{emptyText}</p>}
      <ul className="space-y-2">
        {sorted.map((item, index) => (
          <li key={item.id}>
            {editingId === item.id ? (
              <InlineForm
                fields={fields}
                initial={Object.fromEntries(fields.map((f) => [f.key, String(item[f.key] ?? '')]))}
                submitLabel="Save changes"
                onCancel={() => setEditingId(null)}
                onSubmit={(values) => {
                  onUpdate(item, values)
                  setEditingId(null)
                }}
              />
            ) : (
              <div className="group flex items-center gap-1 rounded-lg bg-input ring-1 ring-line">
                <div className="min-w-0 flex-1">{renderItem(item)}</div>
                <div className="flex shrink-0 gap-0.5 pr-1.5">
                  <IconButton
                    aria-label="Move up"
                    title="Move up"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={13} />
                  </IconButton>
                  <IconButton
                    aria-label="Move down"
                    title="Move down"
                    disabled={index === sorted.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={13} />
                  </IconButton>
                  <IconButton aria-label="Edit" title="Edit" onClick={() => setEditingId(item.id)}>
                    <Pencil size={13} />
                  </IconButton>
                  <IconButton
                    aria-label="Delete"
                    title="Delete"
                    onClick={() => void remove(item)}
                    className="hover:text-red-400"
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="mt-2">
          <InlineForm
            fields={fields}
            initial={{}}
            submitLabel={saveLabel}
            onCancel={() => setAdding(false)}
            onSubmit={(values) => {
              onCreate(values)
              setAdding(false)
            }}
          />
        </div>
      ) : (
        <Button className="mt-2" onClick={() => setAdding(true)}>
          {addLabel}
        </Button>
      )}
    </div>
  )
}
