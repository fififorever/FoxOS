import { useState } from 'react'
import { Download, Pencil, Pill, Plus, RefreshCcw, Trash2 } from 'lucide-react'
import type { Medication } from '@shared/care/models'
import { refreshCare } from '@/os/care/runtime'
import {
  careTimezone,
  deleteMedication,
  effectiveState,
  nextAllowedDose,
  nextDose,
  refillMedication,
} from '@/os/care/services'
import { notify } from '@/os/notifications/store'
import { getSettings } from '@/os/settings/store'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { dialogs } from '@/os/ui/dialogs'
import { cn } from '@/lib/format'
import { MobileBack } from '@/shell/ui/MobileTabs'
import { Button, EmptyState } from '@/shell/ui/controls'
import { downloadCanvas, stampKey } from '@/lib/exportCanvas'
import { buildMedicationsPng } from './exportPng'
import { formatRelative, scheduleText, supplyInfo } from './format'
import { MedicationForm } from './MedicationForm'
import { Badge } from './TodayView'

export async function refillInteractive(med: Medication) {
  const value = await dialogs.prompt(`Refill ${med.name}`, {
    message: 'How many were added to your supply?',
    defaultValue: '30',
    confirmLabel: 'Add to supply',
  })
  if (value === null) return
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000) {
    notify({
      title: 'Refill not recorded',
      message: 'Enter a quantity greater than 0.',
      tone: 'error',
      icon: 'medications',
    })
    return
  }
  refillMedication(med, amount)
  refreshCare()
}

export async function deleteInteractive(med: Medication, after?: () => void) {
  const ok = await dialogs.confirm(`Delete ${med.name}?`, {
    message: 'Its history will be removed too.',
    confirmLabel: 'Delete',
    danger: true,
  })
  if (!ok) return
  deleteMedication(med.id)
  after?.()
}

function statusLine(med: Medication, now: number): string {
  if (med.scheduleKind === 'AS_NEEDED') {
    if (!med.isActive) return 'Hidden from Today'
    const allowedAt = nextAllowedDose(med, now)
    return allowedAt ? `Next dose allowed ${formatRelative(allowedAt, now)}` : 'Log doses as you take them'
  }
  if (!med.isActive) return 'Reminders paused'
  if (effectiveState(med, now).finished) return 'Schedule ended'
  const next = nextDose(med, now)
  return next ? `Next reminder ${formatRelative(next, now)}` : 'No upcoming reminders'
}

export function MedicationsView({
  meds,
  selectedId,
  onSelect,
  now,
  startCreating = false,
}: {
  meds: Medication[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  now: number
  startCreating?: boolean
}) {
  const [creating, setCreating] = useState(startCreating)
  const sorted = [...meds].sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      (nextDose(a, now) ?? Infinity) - (nextDose(b, now) ?? Infinity) ||
      a.name.localeCompare(b.name),
  )
  const selected = meds.find((m) => m.id === selectedId)

  const exportPng = async () => {
    try {
      const canvas = buildMedicationsPng(sorted, { name: getSettings().userName, timezone: careTimezone() })
      await downloadCanvas(canvas, `medications-${stampKey()}.png`)
    } catch (error) {
      console.error('PNG export failed', error)
      notify({
        title: 'Export failed',
        message: 'The export could not be generated. Please try again.',
        tone: 'error',
        icon: 'medications',
      })
    }
  }

  const startCreate = () => {
    onSelect(null)
    setCreating(true)
  }

  return (
    <div className="flex h-full min-w-0 flex-1">
      {/* On a phone the list and the editor take turns: the list until something is open. */}
      <div
        className={cn(
          'flex w-[22rem] shrink-0 flex-col border-r border-line @max-2xl/app:w-full @max-2xl/app:border-r-0',
          (creating || selected) && '@max-2xl/app:hidden',
        )}
      >
        <div className="flex gap-2 p-3">
          <Button variant="primary" className="flex-1" onClick={startCreate}>
            <Plus size={14} /> Add
          </Button>
          <Button
            onClick={() => void exportPng()}
            disabled={meds.length === 0}
            title="Export a medication list for your provider"
          >
            <Download size={14} /> Export
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3">
          {sorted.length === 0 && <p className="py-8 text-center text-[0.82rem] text-faint">No medications yet</p>}
          {sorted.map((med) => {
            const supply = supplyInfo(med)
            return (
              <button
                key={med.id}
                type="button"
                onClick={() => {
                  setCreating(false)
                  onSelect(med.id)
                }}
                onContextMenu={contextMenuHandler(() => [
                  { label: 'Edit', icon: Pencil, action: () => onSelect(med.id) },
                  {
                    label: 'Refill',
                    icon: RefreshCcw,
                    disabled: med.quantityRemaining === null,
                    action: () => void refillInteractive(med),
                  },
                  separator,
                  {
                    label: 'Delete',
                    icon: Trash2,
                    danger: true,
                    action: () => void deleteInteractive(med, () => onSelect(null)),
                  },
                ])}
                className={cn(
                  'block w-full rounded-xl border border-line p-3 text-left transition',
                  med.id === selectedId ? 'bg-accent/10 ring-1 ring-accent/40' : 'hover:bg-hover',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{med.name}</p>
                    <p className="truncate text-[0.8rem] text-muted">
                      {med.dosage || 'No dosage'} · {scheduleText(med)}
                    </p>
                    <p className="mt-0.5 text-[0.74rem] text-faint">{statusLine(med, now)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge className={med.isActive ? 'bg-emerald-500/15 text-emerald-500' : undefined}>
                      {med.isActive ? (med.scheduleKind === 'AS_NEEDED' ? 'as needed' : 'active') : 'paused'}
                    </Badge>
                    {supply && (
                      <Badge
                        className={
                          supply.low
                            ? supply.empty
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-amber-500/15 text-amber-500'
                            : undefined
                        }
                      >
                        {supply.label}
                      </Badge>
                    )}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
      <div className={cn('min-w-0 flex-1 overflow-y-auto', !creating && !selected && '@max-2xl/app:hidden')}>
        <MobileBack label="Medications" className="mx-3 mt-2" onClick={() => (setCreating(false), onSelect(null))} />
        {creating ? (
          <MedicationForm
            key="new"
            onSaved={(id) => {
              setCreating(false)
              onSelect(id)
            }}
            onCancel={() => setCreating(false)}
          />
        ) : selected ? (
          <div>
            <div className="flex justify-end gap-2 px-5 pt-4">
              {selected.quantityRemaining !== null && (
                <Button onClick={() => void refillInteractive(selected)}>
                  <RefreshCcw size={13} /> Refill
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => void deleteInteractive(selected, () => onSelect(null))}
                className="text-red-400"
              >
                <Trash2 size={13} /> Delete
              </Button>
            </div>
            {/* Remount when the supply changes (refill) so the form shows the new count. */}
            <MedicationForm
              key={`${selected.id}:${selected.quantityRemaining}`}
              medication={selected}
              onSaved={() => notify({ title: 'Saved', message: selected.name, icon: 'medications', duration: 2000 })}
              onCancel={() => onSelect(null)}
            />
          </div>
        ) : (
          <EmptyState
            icon={<Pill size={28} />}
            title="Select a medication"
            hint="Pick one on the left to edit it, or add a new one."
            action={{ label: 'Add medication', onClick: startCreate }}
          />
        )}
      </div>
    </div>
  )
}
