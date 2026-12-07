import type { ReactNode } from 'react'

export function Group({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="text-[0.92rem] font-semibold">{title}</h3>
      {description && <p className="mt-0.5 text-[0.78rem] text-faint">{description}</p>}
      <div className="mt-2.5 divide-y divide-line rounded-xl border border-line bg-hover/40">{children}</div>
    </section>
  )
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 px-4 py-2.5 @max-2xl/app:flex-wrap @max-2xl/app:gap-y-2">
      <div className="min-w-0">
        <div className="text-[0.86rem]">{label}</div>
        {hint && <div className="text-[0.74rem] text-faint">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}
