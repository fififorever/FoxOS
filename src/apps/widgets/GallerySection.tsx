import { Plus } from 'lucide-react'
import { useAccount } from '@/os/auth'
import { notify } from '@/os/notifications/store'
import { useRecords } from '@/os/personal/recordStore'
import { serverAvailable } from '@/os/widgets/api'
import { addWidget, widgetStore } from '@/os/widgets/store'
import { Button } from '@/shell/ui/controls'
import { isWidgetAvailable, WIDGET_CATEGORIES, WIDGETS } from '@/widgets/registry'

const CATEGORY_HINTS: Record<string, string> = {
  Basics: 'Simple things that work everywhere',
  Info: 'Weather, news and status from the web',
  Media: 'What to watch next',
  FoxOS: 'Your own FoxOS data, at a glance',
  Homelab: 'Live data from your services, through integrations',
}

export function GallerySection({ onAdded }: { onAdded: (id: string) => void }) {
  useAccount((s) => s.user)
  const placed = useRecords(widgetStore)
  const local = !serverAvailable()

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-5">
      {WIDGET_CATEGORIES.filter((category) => WIDGETS.some((w) => w.category === category && isWidgetAvailable(w))).map(
        (category) => (
          <section key={category} className="mb-6">
            <h3 className="text-[0.92rem] font-semibold">{category}</h3>
            <p className="mb-2.5 text-[0.78rem] text-faint">{CATEGORY_HINTS[category]}</p>
            <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
              {WIDGETS.filter((w) => w.category === category && isWidgetAvailable(w)).map((def) => {
                const count = placed.filter((p) => p.kind === def.kind).length
                return (
                  <div key={def.kind} className="flex flex-col rounded-xl border border-line bg-hover/40 p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
                        <def.icon size={17} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[0.88rem] font-medium">{def.name}</div>
                        <div className="text-[0.7rem] text-faint">
                          {def.defaultSize.w}×{def.defaultSize.h} cells{count ? ` · ${count} on desktop` : ''}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2 flex-1 text-[0.78rem] text-muted">{def.description}</p>
                    {def.needsServer && local && (
                      <p className="mt-1 text-[0.72rem] text-amber-400">Needs the FoxOS server.</p>
                    )}
                    <Button
                      className="mt-2.5 self-start"
                      onClick={() => {
                        const widget = addWidget(def.kind)
                        if (!widget) return
                        notify({
                          title: `${def.name} added`,
                          message: 'It is on your desktop. Adjust it here or right-click it.',
                          icon: 'widgets',
                          duration: 2500,
                        })
                        onAdded(widget.id)
                      }}
                    >
                      <Plus size={14} /> Add to desktop
                    </Button>
                  </div>
                )
              })}
            </div>
          </section>
        ),
      )}
    </div>
  )
}
