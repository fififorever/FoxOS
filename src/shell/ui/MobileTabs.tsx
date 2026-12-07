import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/format'
import { ChevronLeft } from 'lucide-react'

/**
 * An app's sections as a scrolling tab strip, shown instead of its sidebar when the app is
 * narrow on a phone (inside the mobile shell's `app` container). Hidden everywhere else, so
 * desktop windows render exactly as before.
 */
export function MobileTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; icon?: LucideIcon }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="hidden shrink-0 gap-1 overflow-x-auto border-b border-line bg-sidebar px-2 py-1.5 @max-2xl/app:flex [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={cn(
            'flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.88rem] font-medium whitespace-nowrap',
            value === t.id ? 'bg-accent/15 text-accent' : 'text-muted',
          )}
        >
          {t.icon && <t.icon size={15} />}
          {t.label}
        </button>
      ))}
    </div>
  )
}

/** Back to the list, for list-and-detail apps on a phone. Hidden on desktop. */
export function MobileBack({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'hidden h-9 items-center gap-1 rounded-lg pr-2 text-[0.9rem] font-medium text-accent @max-2xl/app:inline-flex',
        className,
      )}
    >
      <ChevronLeft size={18} aria-hidden="true" /> {label}
    </button>
  )
}
