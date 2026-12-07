import { useEffect, useMemo, useState } from 'react'
import { Ban, Bell, CalendarClock, MapPin, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import type { Appointment } from '@shared/care/models'
import { formatInTimezone } from '@shared/care/timezone'
import type { AppProps } from '@/os/apps/types'
import { careTimezone, normalizeOffsets, useCareSettings } from '@/os/care/services'
import { appointmentStore } from '@/os/care/stores'
import { launchApp } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { useRecords } from '@/os/personal/recordStore'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { Button, EmptyState, Switch, TextInput } from '@/shell/ui/controls'
import { Chip, Field, ListItem, ListPane, TextArea } from '@/shell/ui/personal'
import { MobileBack } from '@/shell/ui/MobileTabs'
import {
  formatRelative,
  fromLocalInput,
  MAX_OFFSET_MINUTES,
  MAX_OFFSETS,
  OFFSET_PRESETS,
  offsetLabel,
  toLocalInput,
} from './time'

type Draft = { title: string; startsAt: string; location: string; notes: string; reminderOffsets: number[] }

const NEW = '__new__'

function draftFrom(appt: Appointment | null, tz: string): Draft {
  if (appt)
    return {
      title: appt.title,
      startsAt: toLocalInput(appt.startsAt, tz),
      location: appt.location,
      notes: appt.notes,
      reminderOffsets: [...appt.reminderOffsets],
    }
  // New appointments default to tomorrow at 09:00 in the care timezone.
  const tomorrow = toLocalInput(Date.now() + 86_400_000, tz).slice(0, 10)
  return { title: '', startsAt: `${tomorrow}T09:00`, location: '', notes: '', reminderOffsets: [1440, 60] }
}

export function AppointmentsApp({ windowId, params }: AppProps) {
  const appointments = useRecords(appointmentStore)
  const tz = useCareSettings((s) => s.settings.timezone)
  const [includePast, setIncludePast] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const now = Date.now()

  // MedReminder's list: upcoming and not cancelled, unless past & cancelled are shown.
  const visible = useMemo(
    () =>
      appointments
        .filter((a) => includePast || (a.startsAt >= now && !a.cancelled))
        .sort((a, b) => a.startsAt - b.startsAt),
    [appointments, includePast],
  )
  const current = selected && selected !== NEW ? (appointments.find((a) => a.id === selected) ?? null) : null
  useWindowTitle(
    selected === NEW ? 'New appointment · Appointments' : current ? `${current.title} · Appointments` : 'Appointments',
  )

  // One-shot launch params: { id } opens an appointment, { new: '1' } starts a new one.
  useEffect(() => {
    if (typeof params.id === 'string') {
      setSelected(params.id)
      const appt = appointmentStore.get(params.id)
      if (appt && (appt.cancelled || appt.startsAt < Date.now())) setIncludePast(true)
      useWindows.getState().updateParams(windowId, { id: undefined })
    } else if (params.new) {
      setSelected(NEW)
      useWindows.getState().updateParams(windowId, { new: undefined })
    }
  }, [params.id, params.new, windowId])

  const toggleCancelled = (appt: Appointment) => appointmentStore.update(appt.id, { cancelled: !appt.cancelled })
  const remove = async (appt: Appointment) => {
    const ok = await dialogs.confirm(`Delete "${appt.title}" permanently?`, { confirmLabel: 'Delete', danger: true })
    if (!ok) return
    appointmentStore.remove(appt.id)
    if (selected === appt.id) setSelected(null)
  }

  return (
    <div className="flex h-full">
      <ListPane
        narrowHidden={selected !== null}
        header={
          <>
            <Button variant="primary" className="w-full" onClick={() => setSelected(NEW)}>
              <Plus size={15} /> Add appointment
            </Button>
            <label className="flex items-center justify-between px-1 text-[0.8rem] text-muted">
              Show past & cancelled
              <Switch label="Show past and cancelled" checked={includePast} onChange={setIncludePast} />
            </label>
          </>
        }
        footer={`${visible.length} appointment${visible.length === 1 ? '' : 's'} · times in ${tz}`}
      >
        {visible.length === 0 && (
          <p className="px-2 py-6 text-center text-[0.8rem] text-faint">
            {includePast ? 'No appointments yet.' : 'Nothing coming up.'}
          </p>
        )}
        {visible.map((appt) => (
          <ListItem
            key={appt.id}
            selected={selected === appt.id}
            onClick={() => setSelected(appt.id)}
            onContextMenu={contextMenuHandler(() => [
              { label: 'Open', icon: CalendarClock, action: () => setSelected(appt.id) },
              {
                label: appt.cancelled ? 'Restore appointment' : 'Cancel appointment',
                icon: appt.cancelled ? RotateCcw : Ban,
                action: () => toggleCancelled(appt),
              },
              separator,
              { label: 'Delete', icon: Trash2, danger: true, action: () => void remove(appt) },
            ])}
            title={<span className={cn(appt.cancelled && 'line-through opacity-60')}>{appt.title}</span>}
            meta={
              <>
                {formatInTimezone(new Date(appt.startsAt), tz)}
                {appt.location ? ` · ${appt.location}` : ''}
              </>
            }
          >
            <span className="mt-1 flex items-center gap-1.5">
              {appt.cancelled ? (
                <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[0.68rem] font-medium text-red-400">
                  Cancelled
                </span>
              ) : (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[0.68rem] font-medium',
                    appt.startsAt >= now ? 'bg-emerald-500/15 text-emerald-400' : 'bg-hover text-faint',
                  )}
                >
                  {formatRelative(appt.startsAt, now)}
                </span>
              )}
            </span>
          </ListItem>
        ))}
      </ListPane>

      <div className={cn('min-w-0 flex-1 overflow-y-auto', selected === null && '@max-2xl/app:hidden')}>
        <MobileBack label="Appointments" className="mx-3 mt-2" onClick={() => setSelected(null)} />
        {selected === NEW ? (
          <AppointmentEditor
            key={NEW}
            appointment={null}
            tz={tz}
            onSaved={(id) => setSelected(id)}
            onClose={() => setSelected(null)}
          />
        ) : current ? (
          <AppointmentEditor
            key={current.id}
            appointment={current}
            tz={tz}
            onSaved={() => undefined}
            onClose={() => setSelected(null)}
            onToggleCancelled={() => toggleCancelled(current)}
            onDelete={() => void remove(current)}
          />
        ) : (
          <EmptyState
            icon={<CalendarClock size={30} />}
            title={appointments.length ? 'No appointment selected' : 'No appointments'}
            hint="Add appointments and get reminded before they start."
            action={{ label: 'Add appointment', onClick: () => setSelected(NEW) }}
          />
        )}
      </div>
    </div>
  )
}

function AppointmentEditor(props: {
  appointment: Appointment | null
  tz: string
  onSaved: (id: string) => void
  onClose: () => void
  onToggleCancelled?: () => void
  onDelete?: () => void
}) {
  const { appointment, tz } = props
  const [draft, setDraft] = useState<Draft>(() => draftFrom(appointment, tz))
  const [custom, setCustom] = useState({ amount: '', unit: 'minutes' as 'minutes' | 'hours' | 'days' })
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))

  // Re-sync when the record changes elsewhere (e.g. cancelled from the list).
  useEffect(() => {
    if (appointment) setDraft(draftFrom(appointment, careTimezone()))
  }, [appointment?.modified, appointment])

  const dirty = !appointment || JSON.stringify(draft) !== JSON.stringify(draftFrom(appointment, tz))

  const toggleOffset = (offset: number) =>
    set({
      reminderOffsets: draft.reminderOffsets.includes(offset)
        ? draft.reminderOffsets.filter((o) => o !== offset)
        : normalizeOffsets([...draft.reminderOffsets, offset]),
    })

  const addCustom = () => {
    const amount = Number(custom.amount)
    const minutes = Math.round(amount * (custom.unit === 'days' ? 1440 : custom.unit === 'hours' ? 60 : 1))
    if (!Number.isFinite(amount) || amount < 0 || minutes > MAX_OFFSET_MINUTES)
      return setError('Reminders can be at most 14 days before the start.')
    if (!draft.reminderOffsets.includes(minutes) && draft.reminderOffsets.length >= MAX_OFFSETS)
      return setError(`At most ${MAX_OFFSETS} reminders per appointment.`)
    setError(null)
    set({ reminderOffsets: normalizeOffsets([...draft.reminderOffsets, minutes]) })
    setCustom({ ...custom, amount: '' })
  }

  const save = () => {
    const title = draft.title.trim()
    const startsAt = fromLocalInput(draft.startsAt, tz)
    if (!title) return setError('Give the appointment a title.')
    if (startsAt === null) return setError('Choose a date and time.')
    if (draft.reminderOffsets.length > MAX_OFFSETS) return setError(`At most ${MAX_OFFSETS} reminders per appointment.`)
    setError(null)
    const fields = {
      title: title.slice(0, 255),
      startsAt,
      location: draft.location.slice(0, 512),
      notes: draft.notes.slice(0, 2048),
      reminderOffsets: normalizeOffsets(draft.reminderOffsets),
    }
    if (appointment) {
      appointmentStore.update(appointment.id, fields)
      notify({ title: 'Appointment saved', message: title, icon: 'appointments', duration: 2500 })
    } else {
      const created = appointmentStore.create({ ...fields, cancelled: false })
      notify({ title: 'Appointment added', message: title, icon: 'appointments', duration: 2500 })
      props.onSaved(created.id)
    }
  }

  const presets = [...new Set([...OFFSET_PRESETS, ...draft.reminderOffsets])].sort((a, b) => b - a)

  return (
    <div className="mx-auto max-w-xl px-7 py-6">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-[1.2rem] font-semibold">{appointment ? 'Edit appointment' : 'New appointment'}</h2>
        {appointment?.cancelled && (
          <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-[0.74rem] font-medium text-red-400">
            Cancelled
          </span>
        )}
      </div>

      <div className="space-y-4">
        <Field label="Title">
          <TextInput
            autoFocus={!appointment}
            maxLength={255}
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Therapy session"
          />
        </Field>
        <Field label="Date and time" hint={`Interpreted in ${tz} (Settings > Reminders).`}>
          <TextInput type="datetime-local" value={draft.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
        </Field>
        <Field label="Location (optional)">
          <label className="relative block">
            <MapPin size={14} className="pointer-events-none absolute top-2.5 left-2.5 text-faint" />
            <TextInput
              maxLength={512}
              value={draft.location}
              onChange={(e) => set({ location: e.target.value })}
              placeholder="123 Main St, Suite 4"
              className="pl-8"
            />
          </label>
        </Field>

        <Field
          label="Remind me"
          hint={`Up to ${MAX_OFFSETS} reminders, sent through the channels in Settings > Reminders.`}
        >
          <div className="flex flex-wrap gap-1.5">
            {presets.map((offset) => (
              <Chip key={offset} active={draft.reminderOffsets.includes(offset)} onClick={() => toggleOffset(offset)}>
                {offsetLabel(offset)}
              </Chip>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <TextInput
              type="number"
              min={0}
              step="any"
              value={custom.amount}
              onChange={(e) => setCustom({ ...custom, amount: e.target.value })}
              placeholder="Custom"
              className="w-24"
              onKeyDown={(e) => e.key === 'Enter' && addCustom()}
            />
            <select
              value={custom.unit}
              onChange={(e) => setCustom({ ...custom, unit: e.target.value as typeof custom.unit })}
              className="h-8 rounded-lg bg-input px-2 text-[0.84rem] text-fg ring-1 ring-line outline-none"
            >
              <option value="minutes">minutes before</option>
              <option value="hours">hours before</option>
              <option value="days">days before</option>
            </select>
            <Button onClick={addCustom} disabled={!custom.amount}>
              <Plus size={13} /> Add
            </Button>
          </div>
          {draft.reminderOffsets.length === 0 && (
            <p className="mt-1 text-[0.76rem] text-faint">No reminders: you won't be notified for this appointment.</p>
          )}
        </Field>

        <Field label="Notes (optional)">
          <TextArea
            rows={4}
            maxLength={2048}
            value={draft.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Bring insurance card"
          />
        </Field>

        {error && (
          <div className="rounded-lg bg-red-500/10 px-3 py-2 text-[0.82rem] text-red-400 ring-1 ring-red-500/20">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button variant="primary" onClick={save} disabled={!dirty}>
            {appointment ? 'Save changes' : 'Add appointment'}
          </Button>
          <Button onClick={props.onClose}>
            <X size={13} /> Close
          </Button>
          <div className="flex-1" />
          {appointment && (
            <>
              <Button onClick={props.onToggleCancelled}>
                {appointment.cancelled ? (
                  <>
                    <RotateCcw size={13} /> Restore
                  </>
                ) : (
                  <>
                    <Ban size={13} /> Cancel appointment
                  </>
                )}
              </Button>
              <Button variant="danger" onClick={props.onDelete}>
                <Trash2 size={13} /> Delete
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => launchApp('settings', { section: 'reminders' })}
          className="flex items-center gap-1.5 pt-2 text-[0.76rem] text-faint hover:text-accent"
        >
          <Bell size={12} /> Choose where reminders go (desktop or Discord) in Settings
        </button>
      </div>
    </div>
  )
}
