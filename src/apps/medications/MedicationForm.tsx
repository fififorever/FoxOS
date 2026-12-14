import { useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import type { Medication } from '@shared/care/models'
import type { ScheduleKind } from '@shared/care/schedule'
import { isValidCronExpression } from '@shared/care/schedule'
import { isValidReminderTime } from '@shared/care/timezone'
import { createMedication, updateMedication, type MedicationInput } from '@/os/care/services'
import { refreshCare } from '@/os/care/runtime'
import { cn } from '@/lib/format'
import { Button, IconButton, Select, Switch, TextInput } from '@/shell/ui/controls'
import { Field, TextArea } from '@/shell/ui/personal'
import { fromDayInput, toDayInput } from './format'

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

type EarlyLogging = 'off' | 'same-day' | 'limited'

type FormState = {
  name: string
  dosage: string
  instructions: string
  scheduleKind: ScheduleKind
  times: string[]
  daysOfWeek: number[]
  daysOfMonth: number[]
  intervalHours: string
  cronExpression: string
  startDate: string
  endDate: string
  isActive: boolean
  earlyLogging: EarlyLogging
  earlyWindowMinutes: string
  trackSupply: boolean
  quantityRemaining: string
  quantityPerDose: string
  refillThresholdDays: string
  limitDoses: boolean
  minIntervalHours: string
}

function initialState(med?: Medication): FormState {
  return {
    name: med?.name ?? '',
    dosage: med?.dosage ?? '',
    instructions: med?.instructions ?? '',
    scheduleKind: med?.scheduleKind ?? 'DAILY',
    times: med?.times.length ? med.times : ['09:00'],
    daysOfWeek: med?.daysOfWeek.length ? med.daysOfWeek : [1, 3, 5],
    daysOfMonth: med?.daysOfMonth.length ? med.daysOfMonth : [1],
    intervalHours: med?.intervalMinutes ? String(med.intervalMinutes / 60) : '8',
    cronExpression: med?.cronExpression ?? '0 9 * * *',
    startDate: toDayInput(med?.startDate ?? null),
    endDate: toDayInput(med?.endDate ?? null),
    isActive: med?.isActive ?? true,
    earlyLogging: med?.allowEarlySameDay ? (med.earlyWindowMinutes == null ? 'same-day' : 'limited') : 'off',
    earlyWindowMinutes: String(med?.earlyWindowMinutes ?? 60),
    trackSupply: med ? med.quantityRemaining !== null : false,
    quantityRemaining: med?.quantityRemaining != null ? String(med.quantityRemaining) : '30',
    quantityPerDose: med ? String(med.quantityPerDose) : '1',
    refillThresholdDays: med ? String(med.refillThresholdDays) : '7',
    limitDoses: !!med?.minIntervalMinutes,
    minIntervalHours: med?.minIntervalMinutes ? String(+(med.minIntervalMinutes / 60).toFixed(2)) : '2',
  }
}

/** Validation rules from MedReminder's createMedicationSchema. Returns a list of problems. */
function validate(form: FormState, input: MedicationInput): string[] {
  const errors: string[] = []
  if (!input.name.trim() || input.name.length > 255) errors.push('Name is required (up to 255 characters).')
  if (input.dosage.length > 255) errors.push('Dosage can be at most 255 characters.')
  if (input.instructions.length > 2048) errors.push('Instructions can be at most 2048 characters.')
  const timed = ['DAILY', 'WEEKLY', 'MONTHLY'].includes(input.scheduleKind)
  if (timed && input.times.length === 0) errors.push('At least one time is required.')
  if (timed && input.times.some((t) => !isValidReminderTime(t))) errors.push('Times must be HH:mm.')
  if (input.scheduleKind === 'WEEKLY' && input.daysOfWeek.length === 0) errors.push('Pick at least one day.')
  if (input.scheduleKind === 'MONTHLY' && input.daysOfMonth.length === 0)
    errors.push('Pick at least one day of the month.')
  if (
    input.scheduleKind === 'INTERVAL' &&
    (!input.intervalMinutes || input.intervalMinutes < 5 || input.intervalMinutes > 60 * 24 * 90)
  )
    errors.push('Interval must be between 5 minutes and 90 days.')
  if (
    input.scheduleKind === 'CRON' &&
    (!input.cronExpression || input.cronExpression.length > 100 || !isValidCronExpression(input.cronExpression))
  )
    errors.push('Invalid cron expression.')
  if (input.startDate && input.endDate && input.endDate < input.startDate)
    errors.push('End date must be after start date.')
  if (
    input.earlyWindowMinutes != null &&
    (!Number.isSafeInteger(input.earlyWindowMinutes) || input.earlyWindowMinutes < 1)
  ) {
    errors.push('Enter a positive whole number of minutes for early logging.')
  }
  if (form.trackSupply) {
    if (input.quantityRemaining === null || !(input.quantityRemaining >= 0) || input.quantityRemaining > 100_000)
      errors.push('Remaining supply must be between 0 and 100,000.')
    if (!(input.quantityPerDose > 0) || input.quantityPerDose > 100)
      errors.push('Per dose must be more than 0 and at most 100.')
  }
  if (
    input.minIntervalMinutes !== null &&
    !(input.minIntervalMinutes! >= 5 && input.minIntervalMinutes! <= 60 * 24 * 30)
  )
    errors.push('Time between doses must be between 5 minutes and 30 days.')
  if (!Number.isInteger(input.refillThresholdDays) || input.refillThresholdDays < 1 || input.refillThresholdDays > 90)
    errors.push('Refill warning must be 1 to 90 days.')
  return errors
}

export function MedicationForm({
  medication,
  onSaved,
  onCancel,
}: {
  medication?: Medication
  onSaved: (id: string) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState<FormState>(() => initialState(medication))
  const [errors, setErrors] = useState<string[]>([])
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }))
  const toggle = (key: 'daysOfWeek' | 'daysOfMonth', day: number) =>
    set(key, form[key].includes(day) ? form[key].filter((d) => d !== day) : [...form[key], day].sort((a, b) => a - b))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const kind = form.scheduleKind
    const input: MedicationInput = {
      name: form.name.trim(),
      dosage: form.dosage.trim(),
      instructions: form.instructions.trim(),
      scheduleKind: kind,
      times: ['DAILY', 'WEEKLY', 'MONTHLY'].includes(kind) ? [...new Set(form.times)].sort() : [],
      daysOfWeek: kind === 'WEEKLY' ? form.daysOfWeek : [],
      daysOfMonth: kind === 'MONTHLY' ? form.daysOfMonth : [],
      intervalMinutes: kind === 'INTERVAL' ? Math.round(Number(form.intervalHours) * 60) : null,
      cronExpression: kind === 'CRON' ? form.cronExpression.trim() : null,
      startDate: fromDayInput(form.startDate),
      endDate: fromDayInput(form.endDate, true),
      isActive: form.isActive,
      allowEarlySameDay: kind !== 'AS_NEEDED' && form.earlyLogging !== 'off',
      earlyWindowMinutes:
        kind !== 'AS_NEEDED' && form.earlyLogging === 'limited' ? Number(form.earlyWindowMinutes) : null,
      quantityRemaining: form.trackSupply ? Number(form.quantityRemaining) : null,
      quantityPerDose: form.trackSupply ? Number(form.quantityPerDose) : 1,
      refillThresholdDays: Number(form.refillThresholdDays) || 7,
      minIntervalMinutes:
        kind === 'AS_NEEDED' && form.limitDoses ? Math.round(Number(form.minIntervalHours) * 60) : null,
    }
    const problems = validate(form, input)
    setErrors(problems)
    if (problems.length) return
    if (medication) {
      updateMedication(medication.id, input)
      onSaved(medication.id)
    } else {
      onSaved(createMedication(input).id)
    }
    refreshCare()
  }

  const chip = (selected: boolean) =>
    cn(
      'rounded-lg py-1.5 text-[0.82rem] font-medium transition',
      selected ? 'bg-accent text-accent-fg' : 'bg-input text-muted ring-1 ring-line hover:text-fg',
    )

  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-4 p-5">
      <h2 className="text-[1.15rem] font-semibold">{medication ? `Edit ${medication.name}` : 'Add medication'}</h2>
      <Field label="Name">
        <TextInput
          autoFocus
          maxLength={255}
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
          placeholder="Sertraline"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dosage">
          <TextInput
            maxLength={255}
            value={form.dosage}
            onChange={(e) => set('dosage', e.target.value)}
            placeholder="50 mg"
          />
        </Field>
        <Field label="Schedule type">
          <Select
            value={form.scheduleKind}
            onChange={(e) => set('scheduleKind', e.target.value as ScheduleKind)}
            className="w-full"
          >
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
            <option value="INTERVAL">Every N hours</option>
            <option value="CRON">Custom (cron)</option>
            <option value="AS_NEEDED">As needed (no reminders)</option>
          </Select>
        </Field>
      </div>

      {['DAILY', 'WEEKLY', 'MONTHLY'].includes(form.scheduleKind) && (
        <Field label="Times">
          <div className="space-y-2">
            {form.times.map((time, index) => (
              <div key={index} className="flex items-center gap-2">
                <TextInput
                  type="time"
                  required
                  value={time}
                  onChange={(e) =>
                    set(
                      'times',
                      form.times.map((t, i) => (i === index ? e.target.value : t)),
                    )
                  }
                  className="w-36"
                />
                {form.times.length > 1 && (
                  <IconButton
                    aria-label="Remove time"
                    onClick={() =>
                      set(
                        'times',
                        form.times.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <X size={14} />
                  </IconButton>
                )}
              </div>
            ))}
            {form.times.length < 12 && (
              <Button onClick={() => set('times', [...form.times, '21:00'])}>
                <Plus size={13} /> Add time
              </Button>
            )}
          </div>
        </Field>
      )}

      {form.scheduleKind === 'WEEKLY' && (
        <Field label="Days of the week">
          <div className="grid grid-cols-7 gap-1.5">
            {DAY_LABELS.map((label, day) => (
              <button
                key={label}
                type="button"
                aria-pressed={form.daysOfWeek.includes(day)}
                onClick={() => toggle('daysOfWeek', day)}
                className={chip(form.daysOfWeek.includes(day))}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>
      )}

      {form.scheduleKind === 'AS_NEEDED' && (
        <>
          <p className="rounded-lg bg-hover px-3.5 py-2.5 text-[0.82rem] text-muted ring-1 ring-line">
            No reminders will be sent. Log doses from Today whenever you take one; they still count toward your history.
          </p>
          <div className="space-y-3 rounded-xl bg-hover/50 p-3 ring-1 ring-line">
            <div className="flex items-center justify-between text-[0.86rem] font-medium">
              Limit how often it can be taken
              <Switch
                label="Limit how often it can be taken"
                checked={form.limitDoses}
                onChange={(v) => set('limitDoses', v)}
              />
            </div>
            {form.limitDoses && (
              <Field
                label="Minimum time between doses (hours)"
                hint="Counted from the last dose you logged, e.g. 2 for nicotine gum, 24 for once a day"
              >
                <TextInput
                  type="number"
                  min={0.25}
                  step={0.25}
                  required
                  value={form.minIntervalHours}
                  onChange={(e) => set('minIntervalHours', e.target.value)}
                  className="w-36"
                />
              </Field>
            )}
          </div>
        </>
      )}

      {form.scheduleKind === 'MONTHLY' && (
        <Field label="Days of the month" hint="Days past a month's end fall on its last day (31 = last day)">
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={form.daysOfMonth.includes(day)}
                onClick={() => toggle('daysOfMonth', day)}
                className={chip(form.daysOfMonth.includes(day))}
              >
                {day}
              </button>
            ))}
          </div>
        </Field>
      )}

      {form.scheduleKind === 'INTERVAL' && (
        <Field label="Every (hours)" hint="e.g. 8 = three times a day, counted from the previous dose">
          <TextInput
            type="number"
            min={0.5}
            step={0.5}
            required
            value={form.intervalHours}
            onChange={(e) => set('intervalHours', e.target.value)}
            className="w-36"
          />
        </Field>
      )}

      {form.scheduleKind === 'CRON' && (
        <Field label="Cron expression" hint="minute hour day month weekday, evaluated in your reminder timezone">
          <TextInput
            required
            value={form.cronExpression}
            onChange={(e) => set('cronExpression', e.target.value)}
            placeholder="0 9 * * *"
            className="font-mono"
          />
        </Field>
      )}

      {form.scheduleKind !== 'AS_NEEDED' && (
        <div className="space-y-3">
          <Field
            label="Early logging"
            hint="Early logging is available on the scheduled day in your reminder timezone."
          >
            <Select
              value={form.earlyLogging}
              onChange={(e) => set('earlyLogging', e.target.value as EarlyLogging)}
              className="w-full"
            >
              <option value="off">Off</option>
              <option value="same-day">Any time on the scheduled day</option>
              <option value="limited">Within a time window</option>
            </Select>
          </Field>
          {form.earlyLogging === 'limited' && (
            <Field label="Minutes before the scheduled time">
              <TextInput
                type="number"
                min={1}
                step={1}
                required
                value={form.earlyWindowMinutes}
                onChange={(e) => set('earlyWindowMinutes', e.target.value)}
                className="w-36"
              />
            </Field>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Start date (optional)">
          <TextInput type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} />
        </Field>
        <Field label="End date (optional)">
          <TextInput type="date" value={form.endDate} onChange={(e) => set('endDate', e.target.value)} />
        </Field>
      </div>

      <div className="space-y-3 rounded-xl bg-hover/50 p-3 ring-1 ring-line">
        <div className="flex items-center justify-between text-[0.86rem] font-medium">
          Track remaining supply
          <Switch label="Track remaining supply" checked={form.trackSupply} onChange={(v) => set('trackSupply', v)} />
        </div>
        {form.trackSupply && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Remaining">
                <TextInput
                  type="number"
                  min={0}
                  step={0.5}
                  required
                  value={form.quantityRemaining}
                  onChange={(e) => set('quantityRemaining', e.target.value)}
                />
              </Field>
              <Field label="Per dose">
                <TextInput
                  type="number"
                  min={0.5}
                  step={0.5}
                  required
                  value={form.quantityPerDose}
                  onChange={(e) => set('quantityPerDose', e.target.value)}
                />
              </Field>
              <Field label="Warn at (days)">
                <TextInput
                  type="number"
                  min={1}
                  max={90}
                  required
                  value={form.refillThresholdDays}
                  onChange={(e) => set('refillThresholdDays', e.target.value)}
                />
              </Field>
            </div>
            <p className="text-[0.76rem] text-faint">
              The count goes down each time you log a dose, and you'll get a refill reminder when the estimated supply
              drops to the warning level.
            </p>
          </>
        )}
      </div>

      <Field label="Instructions (optional)">
        <TextArea
          rows={3}
          maxLength={2048}
          value={form.instructions}
          onChange={(e) => set('instructions', e.target.value)}
          placeholder="Take with food"
        />
      </Field>

      <div className="flex items-center justify-between text-[0.86rem] font-medium">
        Reminders active
        <Switch label="Reminders active" checked={form.isActive} onChange={(v) => set('isActive', v)} />
      </div>

      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-lg bg-red-500/10 px-3 py-2 text-[0.82rem] text-red-400 ring-1 ring-red-500/20"
        >
          {errors.map((e) => (
            <div key={e}>{e}</div>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Button type="submit" variant="primary" className="flex-1">
          {medication ? 'Save changes' : 'Add medication'}
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
