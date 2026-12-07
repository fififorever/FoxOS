import { Copy, Minus, Square, X } from 'lucide-react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { cn } from '@/lib/format'
import { AppIcon } from '../ui/AppIcon'

type Props = {
  appId: string
  title: string
  focused: boolean
  maximized: boolean
  onPointerDown: (event: ReactPointerEvent) => void
  onDoubleClick: () => void
  onContextMenu: (event: ReactMouseEvent) => void
  onMinimize: () => void
  onToggleMaximize: () => void
  onClose: () => void
}

function ControlButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={cn(
        'flex h-7 w-8 items-center justify-center rounded-md text-muted transition',
        danger ? 'hover:bg-red-500 hover:text-white' : 'hover:bg-hover hover:text-fg',
      )}
    >
      {children}
    </button>
  )
}

export function WindowTitleBar(props: Props) {
  return (
    <div
      className="flex h-10 shrink-0 items-center gap-2 pr-1.5 pl-3"
      onPointerDown={props.onPointerDown}
      onDoubleClick={props.onDoubleClick}
      onContextMenu={props.onContextMenu}
    >
      <AppIcon appId={props.appId} size={18} />
      <div
        className={cn('min-w-0 flex-1 truncate text-[0.84rem] font-medium', props.focused ? 'text-fg' : 'text-faint')}
      >
        {props.title}
      </div>
      <div className="flex items-center gap-0.5">
        <ControlButton label="Minimize" onClick={props.onMinimize}>
          <Minus size={15} />
        </ControlButton>
        <ControlButton label={props.maximized ? 'Restore' : 'Maximize'} onClick={props.onToggleMaximize}>
          {props.maximized ? <Copy size={12} className="-scale-x-100" /> : <Square size={12} />}
        </ControlButton>
        <ControlButton label="Close" onClick={props.onClose} danger>
          <X size={16} />
        </ControlButton>
      </div>
    </div>
  )
}
