import { Suspense, useEffect } from 'react'
import { Copy, LayoutDashboard, Loader2, Minus, Plus, Trash2 } from 'lucide-react'
import type { WidgetRecord } from '@shared/widgets'
import { useAccount } from '@/os/auth'
import { cn } from '@/lib/format'
import { notify } from '@/os/notifications/store'
import { useRecords } from '@/os/personal/recordStore'
import { cellToPx, gridSize } from '@/os/widgets/grid'
import { duplicateWidget, resizeWidget, widgetStore } from '@/os/widgets/store'
import { useWindows } from '@/os/windows/store'
import { Button, EmptyState, IconButton } from '@/shell/ui/controls'
import { ListItem, ListPane, SectionTitle } from '@/shell/ui/personal'
import { getWidget } from '@/widgets/registry'
import type { AnyWidgetDefinition } from '@/widgets/types'
import { OptionsForm } from './OptionsForm'

const PREVIEW_MAX = { width: 520, height: 300 }

/** The widget exactly as it looks on the desktop, scaled down to fit when it is large. */
function Preview({ widget, def }: { widget: WidgetRecord; def: AnyWidgetDefinition }) {
  const px = cellToPx(widget)
  const scale = Math.min(1, PREVIEW_MAX.width / px.width, PREVIEW_MAX.height / px.height)
  const Widget = def.component
  return (
    <div
      className="flex justify-center rounded-xl bg-input/60 p-4 ring-1 ring-line"
      style={{ height: px.height * scale + 32 }}
    >
      <div style={{ width: px.width * scale, height: px.height * scale }}>
        <div
          className={cn(
            'origin-top-left',
            !def.frameless && 'glass overflow-hidden rounded-2xl bg-surface shadow-window ring-1 ring-line',
          )}
          style={{ width: px.width, height: px.height, transform: `scale(${scale})` }}
        >
          <Suspense fallback={<Loader2 size={18} className="m-auto mt-6 animate-spin text-faint" />}>
            <Widget
              id={widget.id}
              options={{ ...def.defaults, ...widget.options }}
              size={{ w: widget.w, h: widget.h, width: px.width, height: px.height }}
              editing={false}
              setOptions={(patch: object) =>
                widgetStore.update(widget.id, (w) => ({ options: { ...w.options, ...patch } }))
              }
            />
          </Suspense>
        </div>
      </div>
    </div>
  )
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-12 text-[0.8rem] text-muted">{label}</span>
      <IconButton aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus size={14} />
      </IconButton>
      <span className="w-6 text-center text-[0.86rem] tabular-nums">{value}</span>
      <IconButton aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={14} />
      </IconButton>
    </div>
  )
}

export function DesktopSection({
  focusId,
  onFocus,
  onBrowse,
}: {
  focusId?: string
  onFocus: (id: string | undefined) => void
  onBrowse: () => void
}) {
  useAccount((s) => s.user)
  const widgets = useRecords(widgetStore)
  const grid = gridSize(useWindows((s) => s.area))
  const sorted = [...widgets].sort((a, b) => a.y - b.y || b.x - a.x)
  const selected = widgets.find((w) => w.id === focusId) ?? sorted[0]
  const def = selected ? getWidget(selected.kind) : undefined

  useEffect(() => {
    if (selected && selected.id !== focusId) onFocus(selected.id)
  }, [selected, focusId, onFocus])

  if (!widgets.length) {
    return (
      <div className="flex-1">
        <EmptyState
          icon={<LayoutDashboard size={30} />}
          title="No widgets on the desktop"
          hint="Pick some from the gallery."
          action={{ label: 'Browse widgets', onClick: onBrowse }}
        />
      </div>
    )
  }

  const resize = (size: { w: number; h: number }) => {
    if (!resizeWidget(selected!.id, size))
      notify({ title: 'No room', message: 'There is no free space on the desktop for that size.', tone: 'error' })
  }
  const max = def?.maxSize ?? { w: grid.cols, h: grid.rows }

  return (
    <>
      <ListPane width="w-60" footer={`${widgets.length} widget${widgets.length === 1 ? '' : 's'}`}>
        {sorted.map((w) => {
          const d = getWidget(w.kind)
          return (
            <ListItem
              key={w.id}
              selected={w.id === selected?.id}
              onClick={() => onFocus(w.id)}
              title={
                <span className="flex items-center gap-2">
                  {d && <d.icon size={14} className="shrink-0 text-accent" />}
                  {d?.name ?? `Unknown (${w.kind})`}
                </span>
              }
              meta={`${w.w}×${w.h} at column ${w.x + 1}, row ${w.y + 1}`}
            />
          )
        })}
      </ListPane>
      {selected && (
        <div className="min-w-0 flex-1 overflow-y-auto p-5">
          {!def ? (
            <EmptyState
              icon={<LayoutDashboard size={28} />}
              title="This widget no longer exists"
              action={{ label: 'Remove it', onClick: () => widgetStore.remove(selected.id) }}
            />
          ) : (
            <div className="mx-auto max-w-xl space-y-5">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accent">
                  <def.icon size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[1rem] font-semibold">{def.name}</h2>
                  <p className="truncate text-[0.78rem] text-faint">{def.description}</p>
                </div>
                <Button onClick={() => duplicateWidget(selected.id)} title="Duplicate">
                  <Copy size={14} />
                </Button>
                <Button variant="danger" onClick={() => widgetStore.remove(selected.id)}>
                  <Trash2 size={14} /> Remove
                </Button>
              </div>

              <Preview widget={selected} def={def} />

              <div>
                <SectionTitle>Size</SectionTitle>
                <div className="flex flex-wrap gap-6">
                  <Stepper
                    label="Width"
                    value={selected.w}
                    min={def.minSize.w}
                    max={max.w}
                    onChange={(w) => resize({ w, h: selected.h })}
                  />
                  <Stepper
                    label="Height"
                    value={selected.h}
                    min={def.minSize.h}
                    max={max.h}
                    onChange={(h) => resize({ w: selected.w, h })}
                  />
                </div>
              </div>

              <div>
                <SectionTitle>Settings</SectionTitle>
                <OptionsForm
                  def={def}
                  values={{ ...def.defaults, ...selected.options }}
                  onChange={(patch) =>
                    widgetStore.update(selected.id, (w) => ({ options: { ...w.options, ...patch } }))
                  }
                />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}
