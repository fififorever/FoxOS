import { useEffect, useState } from 'react'
import { GripHorizontal, LayoutGrid, Monitor, Plug, type LucideIcon } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { useWindows } from '@/os/windows/store'
import { AppLayout } from '@/shell/ui/AppLayout'
import { useWidgetEditor } from '@/os/widgets/store'
import { cn } from '@/lib/format'
import { DesktopSection } from './DesktopSection'
import { GallerySection } from './GallerySection'
import { IntegrationsSection } from './IntegrationsSection'

type SectionId = 'gallery' | 'desktop' | 'integrations'

const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'gallery', label: 'Gallery', icon: LayoutGrid },
  { id: 'desktop', label: 'On the desktop', icon: Monitor },
  { id: 'integrations', label: 'Integrations', icon: Plug },
]

const isSection = (value: unknown): value is SectionId => SECTIONS.some((s) => s.id === value)

export function WidgetsApp({ params, windowId }: AppProps) {
  const [section, setSection] = useState<SectionId>(isSection(params.section) ? params.section : 'gallery')
  const [focusId, setFocusId] = useState<string | undefined>(typeof params.id === 'string' ? params.id : undefined)
  const editing = useWidgetEditor((s) => s.editing)

  // "Widget settings..." on the desktop deep-links into a section and widget.
  useEffect(() => {
    if (isSection(params.section)) setSection(params.section)
    if (typeof params.id === 'string') setFocusId(params.id)
  }, [params.section, params.id])

  const select = (id: SectionId) => {
    setSection(id)
    useWindows.getState().updateParams(windowId, { subSection: id })
  }

  return (
    <AppLayout
      appId="widgets"
      name="Widgets"
      sections={SECTIONS}
      value={section}
      onChange={select}
      actions={
        <button
          type="button"
          onClick={() => useWidgetEditor.getState().setEditing(!editing)}
          className={cn(
            'flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-left text-[0.84rem] transition',
            editing ? 'bg-accent text-accent-fg' : 'text-muted ring-1 ring-line hover:bg-hover hover:text-fg',
          )}
        >
          <GripHorizontal size={16} />
          {editing ? 'Done arranging' : 'Arrange on desktop'}
        </button>
      }
    >
      <div className="flex h-full min-w-0">
        {section === 'gallery' && (
          <GallerySection
            onAdded={(id) => {
              setFocusId(id)
              select('desktop')
            }}
          />
        )}
        {section === 'desktop' && (
          <DesktopSection focusId={focusId} onFocus={setFocusId} onBrowse={() => select('gallery')} />
        )}
        {section === 'integrations' && <IntegrationsSection />}
      </div>
    </AppLayout>
  )
}
