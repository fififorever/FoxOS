import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/format'

/** Shared section buttons for app sidebars. The parent controls sidebar layout. */
export function SectionNav<T extends string>({
  sections,
  value,
  onChange,
}: {
  sections: { id: T; label: string; icon: LucideIcon }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="space-y-0.5">
      {sections.map((section) => (
        <button
          key={section.id}
          type="button"
          aria-current={value === section.id ? 'page' : undefined}
          onClick={() => onChange(section.id)}
          className={cn(
            'flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.88rem] transition',
            value === section.id ? 'bg-accent/15 text-fg' : 'text-muted hover:bg-hover hover:text-fg',
          )}
        >
          <section.icon size={16} className={value === section.id ? 'text-accent' : ''} />
          {section.label}
        </button>
      ))}
    </div>
  )
}
