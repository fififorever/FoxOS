import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'

/** The FoxOS mark: a geometric fox head drawn with a single stroke. */
export function FoxLogo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-label="FoxOS">
      <path
        d="M10 10 L23 33 L32 27 L41 33 L54 10 L49 41 L32 55 L15 41 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M23 33 L32 43 L41 33" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
    </svg>
  )
}

/** The fox mark shaped like a Lucide icon, so it can be used as an app icon (Fox assistant). */
export const FoxIcon = forwardRef<SVGSVGElement, LucideProps>(function FoxIcon(
  { size = 24, color = 'currentColor', strokeWidth: _strokeWidth, ...props },
  ref,
) {
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 64 64" {...props}>
      <path
        d="M10 10 L23 33 L32 27 L41 33 L54 10 L49 41 L32 55 L15 41 Z"
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M23 33 L32 43 L41 33" fill="none" stroke={color} strokeWidth="4.5" strokeLinejoin="round" />
    </svg>
  )
}) as LucideIcon
