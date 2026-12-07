import { useEffect, useState, type FormEvent } from 'react'
import { accountCanUseApp } from '@shared/apps'
import type { CheckIn } from '@shared/care/models'
import { useAccount } from '@/os/auth'
import { careToday, upsertTodayCheckIn } from '@/os/care/services'
import { sleepLogForDay, sleepStore } from '@/os/sleep/store'
import { cn } from '@/lib/format'
import { Button } from '@/shell/ui/controls'
import { Field, TextArea } from '@/shell/ui/personal'
import { MOOD_FACES, MOOD_LABELS, wellbeingLevel } from './wellbeing'

type FormState = { mood: number | null; energy: number | null; anxiety: number | null; note: string }

const initial = (c: CheckIn | null): FormState => ({
  mood: c?.mood ?? null,
  energy: c?.energy ?? null,
  anxiety: c?.anxiety ?? null,
  note: c?.note ?? '',
})

function RatingRow({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | null
  onChange: (next: number | null) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[0.84rem] font-medium">{label}</span>
      <div className="flex gap-1.5" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={cn(
              'h-8 w-8 rounded-lg text-[0.82rem] font-semibold transition',
              value === n ? 'bg-accent text-accent-fg' : 'bg-input text-muted ring-1 ring-line hover:text-fg',
            )}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Daily check-in: mood required, sleep/energy/anxiety/note optional. Saving again today updates it. */
export function CheckInCard({ today }: { today: CheckIn | null }) {
  const [editing, setEditing] = useState(today === null)
  const [form, setForm] = useState<FormState>(initial(today))
  const [sleep, setSleep] = useState<number | null | undefined>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }))
  const shareWithSleep = useAccount((state) => accountCanUseApp(state.user, 'sleep'))
  const needsSleepRating = shareWithSleep && !today
  const day = careToday()
  const linkedSleep = sleepStore((state) =>
    needsSleepRating ? (sleepLogForDay(state.items, day)?.quality ?? null) : null,
  )
  const sleepRating = sleep === undefined ? (today ? today.sleep : linkedSleep) : sleep

  useEffect(() => {
    if (needsSleepRating) void sleepStore.refresh().catch(() => {})
  }, [needsSleepRating])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (form.mood === null) return setError('Pick a mood first. The rest is optional.')
    if (saving) return
    setError(null)
    if (needsSleepRating && sleep === undefined) {
      setSaving(true)
      await sleepStore.load().catch(() => {})
    }
    const sleepFromLog = needsSleepRating
      ? (sleepLogForDay(sleepStore.getState().items, careToday())?.quality ?? null)
      : null
    const saved = upsertTodayCheckIn(
      { mood: form.mood, sleep, energy: form.energy, anxiety: form.anxiety, note: form.note.slice(0, 1024) },
      sleepFromLog,
    )
    setForm(initial(saved))
    setSleep(undefined)
    setSaving(false)
    setEditing(false)
  }

  if (!editing && today) {
    // The face and word reflect the whole check-in, not the mood selector alone.
    const level = wellbeingLevel(today)
    const details = [
      today.sleep !== null && `Sleep ${today.sleep}/5`,
      today.energy !== null && `Energy ${today.energy}/5`,
      today.anxiety !== null && `Anxiety ${today.anxiety}/5`,
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      <div className="rounded-xl border border-line bg-hover/40 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-[2rem]" aria-hidden>
              {MOOD_FACES[level - 1]}
            </span>
            <div>
              <p className="text-[0.88rem] font-semibold">Checked in, feeling {MOOD_LABELS[level - 1].toLowerCase()}</p>
              <p className="text-[0.76rem] text-faint">{details || 'Come back tomorrow 💙'}</p>
            </div>
          </div>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
        </div>
        {today.note && <p className="selectable mt-3 text-[0.84rem] whitespace-pre-wrap text-muted">{today.note}</p>}
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-hover/40 p-4">
      <div>
        <h3 className="text-[0.95rem] font-semibold">How are you feeling today?</h3>
        <p className="text-[0.76rem] text-faint">Only mood is required. Add whatever else feels useful.</p>
      </div>
      <div className="flex justify-between gap-2">
        {MOOD_FACES.map((face, index) => {
          const value = index + 1
          const selected = form.mood === value
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              aria-label={MOOD_LABELS[index]}
              onClick={() => set('mood', value)}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 rounded-xl py-3 transition',
                selected ? 'bg-accent/20 ring-2 ring-accent' : 'bg-input ring-1 ring-line hover:bg-hover',
              )}
            >
              <span className="text-[1.6rem]">{face}</span>
              <span className={cn('text-[0.72rem] font-medium', selected ? 'text-fg' : 'text-faint')}>
                {MOOD_LABELS[index]}
              </span>
            </button>
          )
        })}
      </div>
      <div className="space-y-2.5 rounded-lg bg-input p-3 ring-1 ring-line">
        <RatingRow label="Sleep" value={sleepRating} onChange={setSleep} />
        <RatingRow label="Energy" value={form.energy} onChange={(v) => set('energy', v)} />
        <RatingRow label="Anxiety" value={form.anxiety} onChange={(v) => set('anxiety', v)} />
      </div>
      <Field label="Note (optional)">
        <TextArea
          rows={3}
          maxLength={1024}
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
          placeholder="Anything on your mind..."
        />
      </Field>
      {error && <p className="text-[0.8rem] text-red-400">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" className="flex-1" disabled={saving}>
          {today ? 'Update check-in' : 'Save check-in'}
        </Button>
        {today && (
          <Button
            variant="ghost"
            onClick={() => {
              setForm(initial(today))
              setSleep(undefined)
              setEditing(false)
            }}
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
