import { useEffect, useState } from 'react'
import { Compass, EyeOff, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/format'
import { useCompanion } from '@/os/companion'
import { launchApp } from '@/os/launch'
import { useSettings } from '@/os/settings/store'
import { contextMenuHandler, separator } from '@/os/ui/contextMenu'
import { widgetStore } from '@/os/widgets/store'
import { FoxLogo } from '@/shell/FoxLogo'
import type { WidgetProps } from '../types'

/** A tiny fox that lives on the desktop and occasionally says something. */
export function FoxWidget({ id, editing }: WidgetProps<Record<string, never>>) {
  const enabled = useSettings((s) => s.settings.companionEnabled)
  const line = useCompanion((s) => s.line)
  const [showBubble, setShowBubble] = useState(false)

  // New lines pop up briefly, then the fox goes quiet again.
  useEffect(() => {
    if (!line) return
    setShowBubble(true)
    const timer = setTimeout(() => setShowBubble(false), 10_000)
    return () => clearTimeout(timer)
  }, [line])

  return (
    <div className="relative flex h-full items-start justify-end">
      {showBubble && line && !editing && (
        <div className="animate-pop-in glass absolute top-14 right-0 z-10 w-64 rounded-2xl rounded-tr-sm bg-elevated px-3.5 py-2.5 text-[0.82rem] text-fg shadow-window">
          <p>{line.text}</p>
          {line.action && (
            <button
              type="button"
              className="mt-1.5 text-[0.78rem] font-medium text-accent hover:underline"
              onClick={() => {
                line.action!.run()
                setShowBubble(false)
              }}
            >
              {line.action.label}
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        aria-label="Fox companion"
        title={
          enabled
            ? 'Fox (click to see what Fox last said, double-click for Spotlight)'
            : 'Fox is resting (the companion is off in Settings)'
        }
        onClick={(e) => {
          e.stopPropagation()
          setShowBubble((v) => !v)
        }}
        onDoubleClick={() => launchApp('spotlight')}
        onContextMenu={contextMenuHandler(() => [
          { label: 'Open Spotlight', icon: Compass, action: () => launchApp('spotlight') },
          { label: 'Ask Fox', icon: MessageCircle, action: () => launchApp('fox') },
          separator,
          { label: 'Hide Fox from desktop', icon: EyeOff, action: () => widgetStore.remove(id) },
        ])}
        className={cn(
          'glass flex h-11 w-11 items-center justify-center rounded-2xl bg-surface text-accent shadow-window transition hover:scale-105',
          (!showBubble || !enabled) && 'opacity-80 hover:opacity-100',
        )}
      >
        <FoxLogo size={24} />
      </button>
    </div>
  )
}
