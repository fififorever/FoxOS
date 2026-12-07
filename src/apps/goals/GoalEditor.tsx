import { useState, type FormEvent } from 'react'
import { Archive, Plus, Trash2, X } from 'lucide-react'
import {
  formatGoalAmount,
  formatGoalProgress,
  fromBaseUnits,
  MAX_GOAL_AMOUNT,
  toBaseUnits,
  type GoalKind,
  type VolumeUnit,
} from '@shared/care/goals'
import { isValidReminderTime } from '@shared/care/timezone'
import type { Goal, GoalEntry } from '@shared/care/models'
import { createGoal, deleteGoal, updateGoal } from '@/os/care/services'
import { dialogs } from '@/os/ui/dialogs'
import { notify } from '@/os/notifications/store'
import { cn } from '@/lib/format'
import { Button, Select, Switch, TextInput } from '@/shell/ui/controls'
import { Field } from '@/shell/ui/personal'
import {
  formatDayLabel,
  formatNumber,
  GOAL_KIND_LABELS,
  GOAL_TEMPLATES,
  goalHistory,
  VOLUME_UNIT_LABELS,
  type GoalTemplate,
} from './goalUtils'

type PresetRow = { label: string; amount: string }

type FormState = {
  name: string
  category: string
  kind: GoalKind
  unitLabel: string
  volumeUnit: VolumeUnit
  /** display units */
  target: string
  /** base units */
  presets: PresetRow[]
  reminderTimes: string[]
  isActive: boolean
}

function initialState(goal: Goal | undefined, target: number | null): FormState {
  return {
    name: goal?.name ?? '',
    category: goal?.category ?? '',
    kind: goal?.kind ?? 'COUNT',
    unitLabel: goal?.unitLabel ?? '',
    volumeUnit: goal?.volumeUnit ?? 'CUP',
    target: goal && target !== null ? formatNumber(fromBaseUnits(target, goal)) : '',
    presets: goal?.presets.map((p) => ({ label: p.label, amount: String(p.amount) })) ?? [],
    reminderTimes: goal?.reminderTimes ?? [],
    isActive: goal?.isActive ?? true,
  }
}

function fromTemplate(t: GoalTemplate): FormState {
  return {
    name: t.name,
    category: t.category,
    kind: t.kind,
    unitLabel: t.unitLabel,
    volumeUnit: t.volumeUnit ?? 'CUP',
    target: String(t.target),
    presets: t.presets.map((p) => ({ label: p.label, amount: String(p.amount) })),
    reminderTimes: t.reminderTimes,
    isActive: true,
  }
}

/** Unit hint for preset amounts, which are always in base units. */
function presetUnit(form: FormState): string {
  if (form.kind === 'VOLUME') return 'mL'
  if (form.kind === 'DURATION') return 'min'
  return form.unitLabel || 'count'
}

type Props = {
  goal?: Goal
  /** Today's target, for prefilling the edit form. */
  currentTarget: number | null
  categories: string[]
  entries: GoalEntry[]
  onDone: (goalId: string | null) => void
}

/** Create/edit form for a goal plus, when editing, its last 30 days. Kind is locked after creation. */
export function GoalEditor({ goal, currentTarget, categories, entries, onDone }: Props) {
  const [form, setForm] = useState<FormState>(() => initialState(goal, currentTarget))
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }))

  const units = {
    kind: form.kind,
    unitLabel: form.unitLabel,
    volumeUnit: form.kind === 'VOLUME' ? form.volumeUnit : null,
  }
  // Compare in display units: a cups round-trip (10 cups = 2365.88 mL) must not read as an edit.
  const targetChanged =
    goal !== undefined && currentTarget !== null && form.target !== formatNumber(fromBaseUnits(currentTarget, units))

  /** Switching display unit keeps the same real amount, e.g. 10 cups becomes 2365.9 mL. */
  const changeVolumeUnit = (volumeUnit: VolumeUnit) => {
    const target = Number(form.target)
    setForm((prev) => ({
      ...prev,
      volumeUnit,
      target:
        prev.target && Number.isFinite(target)
          ? formatNumber(fromBaseUnits(toBaseUnits(target, units), { ...units, volumeUnit }))
          : prev.target,
    }))
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const max = MAX_GOAL_AMOUNT[form.kind]
    const targetBase = toBaseUnits(Number(form.target), units)
    const presets = form.presets
      .filter((p) => p.label.trim() && Number(p.amount) > 0)
      .map((p) => ({ label: p.label.trim().slice(0, 24), amount: Number(p.amount) }))
    const times = [...new Set(form.reminderTimes)].sort()
    if (!form.name.trim()) return setError('Give the goal a name.')
    if (!(targetBase > 0)) return setError('The daily target must be more than zero.')
    if (targetBase > max) return setError(`The target can be at most ${formatGoalAmount(max, units)}.`)
    if (presets.some((p) => p.amount > max)) return setError(`Each button can add at most ${max} ${presetUnit(form)}.`)
    if (form.kind === 'COUNT' && !form.unitLabel.trim()) return setError('Count goals need a unit, e.g. "situps".')
    if (times.some((t) => !isValidReminderTime(t))) return setError('Reminder times must be HH:mm.')

    const fields = {
      name: form.name.trim().slice(0, 120),
      category: form.category.trim().slice(0, 60),
      unitLabel: form.kind === 'COUNT' ? form.unitLabel.trim().slice(0, 24) : '',
      volumeUnit: form.kind === 'VOLUME' ? form.volumeUnit : null,
      presets,
      reminderTimes: times,
    }
    if (goal) {
      // Only send the target when it changed, so saving other fields doesn't add a no-op target row.
      updateGoal(goal.id, {
        ...fields,
        isActive: form.isActive,
        ...(currentTarget === null || targetChanged ? { target: targetBase } : {}),
      })
      notify({ title: 'Goal saved', message: fields.name, icon: 'goals', duration: 2500 })
      onDone(goal.id)
    } else {
      const created = createGoal({
        ...fields,
        kind: form.kind,
        target: targetBase,
        isActive: true,
        sortOrder: Date.now(),
      })
      onDone(created.id)
    }
  }

  const remove = async () => {
    if (!goal) return
    const ok = await dialogs.confirm(`Delete "${goal.name}" and all of its history?`, {
      message: 'Archiving keeps the history instead.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    deleteGoal(goal.id)
    onDone(null)
  }

  // Newest first, skipping days before the goal existed.
  const tracked = goal
    ? goalHistory(goal, entries, 30)
        .filter((d) => d.target !== null)
        .reverse()
    : []

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <form onSubmit={submit} className="space-y-4">
        {!goal && (
          <Field label="Start from a template">
            <div className="flex flex-wrap gap-2">
              {GOAL_TEMPLATES.map((t) => (
                <Button key={t.id} onClick={() => setForm(fromTemplate(t))}>
                  {t.label}
                </Button>
              ))}
            </div>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            <TextInput
              maxLength={120}
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Situps"
            />
          </Field>
          <Field label="Category (optional)">
            <TextInput
              maxLength={60}
              list="goal-categories"
              value={form.category}
              onChange={(e) => set('category', e.target.value)}
              placeholder="Workout"
            />
            <datalist id="goal-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>

        <Field
          label="Measured as"
          hint={goal ? "Can't be changed after creation, since past entries depend on it." : undefined}
        >
          <div className="flex gap-2">
            {(Object.keys(GOAL_KIND_LABELS) as GoalKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                disabled={goal !== undefined}
                aria-pressed={form.kind === kind}
                onClick={() => set('kind', kind)}
                className={cn(
                  'h-8 flex-1 rounded-lg text-[0.84rem] font-medium transition disabled:cursor-not-allowed',
                  form.kind === kind
                    ? 'bg-accent text-accent-fg'
                    : 'bg-input text-muted ring-1 ring-line hover:text-fg disabled:opacity-50',
                )}
              >
                {GOAL_KIND_LABELS[kind]}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label={`Daily target${form.kind === 'DURATION' ? ' (min)' : ''}`}
            hint={targetChanged ? 'Applies from today. Past days keep their old target.' : undefined}
          >
            <TextInput
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={form.target}
              onChange={(e) => set('target', e.target.value)}
              placeholder="10"
            />
          </Field>
          {form.kind === 'COUNT' && (
            <Field label="Unit">
              <TextInput
                maxLength={24}
                value={form.unitLabel}
                onChange={(e) => set('unitLabel', e.target.value)}
                placeholder="situps"
              />
            </Field>
          )}
          {form.kind === 'VOLUME' && (
            <Field label="Show amounts in">
              <Select value={form.volumeUnit} onChange={(e) => changeVolumeUnit(e.target.value as VolumeUnit)}>
                {(Object.keys(VOLUME_UNIT_LABELS) as VolumeUnit[]).map((unit) => (
                  <option key={unit} value={unit}>
                    {VOLUME_UNIT_LABELS[unit]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        <Field
          label={form.kind === 'VOLUME' ? 'Containers' : 'Quick-add buttons'}
          hint={
            form.kind === 'VOLUME'
              ? 'Your real container sizes in mL, e.g. Jug = 900.'
              : `Amounts in ${presetUnit(form)}.`
          }
        >
          <div className="space-y-2">
            {form.presets.map((preset, index) => (
              <div key={index} className="flex gap-2">
                <TextInput
                  maxLength={24}
                  aria-label="Button label"
                  value={preset.label}
                  onChange={(e) =>
                    set(
                      'presets',
                      form.presets.map((p, i) => (i === index ? { ...p, label: e.target.value } : p)),
                    )
                  }
                  placeholder={form.kind === 'VOLUME' ? 'Jug' : '+10'}
                />
                <TextInput
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  aria-label={`Amount in ${presetUnit(form)}`}
                  value={preset.amount}
                  onChange={(e) =>
                    set(
                      'presets',
                      form.presets.map((p, i) => (i === index ? { ...p, amount: e.target.value } : p)),
                    )
                  }
                  placeholder={presetUnit(form)}
                  className="w-28"
                />
                <Button
                  variant="ghost"
                  aria-label="Remove button"
                  onClick={() =>
                    set(
                      'presets',
                      form.presets.filter((_, i) => i !== index),
                    )
                  }
                >
                  <X size={14} />
                </Button>
              </div>
            ))}
            {form.presets.length < 8 && (
              <Button onClick={() => set('presets', [...form.presets, { label: '', amount: '' }])}>
                <Plus size={13} /> Add {form.kind === 'VOLUME' ? 'container' : 'button'}
              </Button>
            )}
          </div>
        </Field>

        <Field label="Reminder times" hint="Each one is skipped if you've already met the goal that day.">
          <div className="space-y-2">
            {form.reminderTimes.map((time, index) => (
              <div key={index} className="flex gap-2">
                <TextInput
                  type="time"
                  value={time}
                  onChange={(e) =>
                    set(
                      'reminderTimes',
                      form.reminderTimes.map((t, i) => (i === index ? e.target.value : t)),
                    )
                  }
                  className="w-36"
                />
                <Button
                  variant="ghost"
                  aria-label="Remove time"
                  onClick={() =>
                    set(
                      'reminderTimes',
                      form.reminderTimes.filter((_, i) => i !== index),
                    )
                  }
                >
                  <X size={14} />
                </Button>
              </div>
            ))}
            {form.reminderTimes.length < 12 && (
              <Button onClick={() => set('reminderTimes', [...form.reminderTimes, '12:00'])}>
                <Plus size={13} /> Add time
              </Button>
            )}
          </div>
        </Field>

        {goal && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-hover/40 px-4 py-3">
            <div>
              <div className="text-[0.86rem]">Active</div>
              <div className="text-[0.74rem] text-faint">
                Turn off to archive: hides it from Today and stops reminders, keeps history.
              </div>
            </div>
            <Switch label="Active" checked={form.isActive} onChange={(v) => set('isActive', v)} />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-500/10 px-3 py-2 text-[0.82rem] text-red-400 ring-1 ring-red-500/20"
          >
            {error}
          </div>
        )}

        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">
            {goal ? 'Save changes' : 'Add goal'}
          </Button>
          <Button onClick={() => onDone(goal?.id ?? null)}>Cancel</Button>
          {goal && (
            <Button variant="ghost" className="text-red-400" onClick={() => void remove()}>
              <Trash2 size={13} /> Delete
            </Button>
          )}
        </div>
      </form>

      {goal && tracked.length > 0 && (
        <section>
          <h3 className="mb-2 flex items-center gap-1.5 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">
            <Archive size={12} /> Last 30 days
          </h3>
          <div className="divide-y divide-line rounded-xl border border-line">
            {tracked.map((day) => (
              <div key={day.day} className="flex items-center justify-between px-4 py-2 text-[0.84rem]">
                <span>{formatDayLabel(day.day)}</span>
                <span className="flex items-center gap-2 text-muted tabular-nums">
                  {day.target !== null
                    ? formatGoalProgress(day.progress, day.target, goal)
                    : formatGoalAmount(day.progress, goal)}
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[0.7rem] font-medium',
                      day.met
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : day.progress > 0
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-hover text-faint',
                    )}
                  >
                    {day.met ? 'met' : day.progress > 0 ? 'partial' : 'none'}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
