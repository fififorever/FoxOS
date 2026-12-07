import type { PointerEvent as ReactPointerEvent } from 'react'

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const HANDLES: { edge: ResizeEdge; className: string; cursor: string }[] = [
  { edge: 'n', className: 'top-[-4px] left-3 right-3 h-[8px]', cursor: 'ns-resize' },
  { edge: 's', className: 'bottom-[-4px] left-3 right-3 h-[8px]', cursor: 'ns-resize' },
  { edge: 'e', className: 'right-[-4px] top-3 bottom-3 w-[8px]', cursor: 'ew-resize' },
  { edge: 'w', className: 'left-[-4px] top-3 bottom-3 w-[8px]', cursor: 'ew-resize' },
  { edge: 'ne', className: 'top-[-5px] right-[-5px] h-4 w-4', cursor: 'nesw-resize' },
  { edge: 'sw', className: 'bottom-[-5px] left-[-5px] h-4 w-4', cursor: 'nesw-resize' },
  { edge: 'nw', className: 'top-[-5px] left-[-5px] h-4 w-4', cursor: 'nwse-resize' },
  { edge: 'se', className: 'bottom-[-5px] right-[-5px] h-4 w-4', cursor: 'nwse-resize' },
]

export function WindowResizeHandles({ onStart }: { onStart: (edge: ResizeEdge, event: ReactPointerEvent) => void }) {
  return (
    <>
      {HANDLES.map(({ edge, className, cursor }) => (
        <div
          key={edge}
          className={`absolute z-10 ${className}`}
          style={{ cursor }}
          onPointerDown={(e) => onStart(edge, e)}
        />
      ))}
    </>
  )
}
