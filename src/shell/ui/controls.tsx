import type { ButtonHTMLAttributes, ComponentProps, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { forwardRef } from 'react'
import { cn } from '@/lib/format'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-110',
  secondary: 'bg-hover text-fg ring-1 ring-line hover:bg-line-strong',
  ghost: 'text-fg hover:bg-hover',
  danger: 'bg-red-500/90 text-white hover:bg-red-500',
}

export function Button({
  variant = 'secondary',
  className,
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-[0.88rem] font-medium transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40',
        BUTTON_VARIANTS[variant],
        className,
      )}
      {...props}
    />
  )
}

export function IconButton({
  className,
  active,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-hover hover:text-fg active:scale-95 disabled:pointer-events-none disabled:opacity-30',
        active && 'bg-hover text-fg',
        className,
      )}
      {...props}
    />
  )
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        'h-9 w-full min-w-0 rounded-lg bg-input px-3 text-[0.9rem] text-fg ring-1 ring-line outline-none placeholder:text-faint focus:ring-2 focus:ring-accent/60',
        className,
      )}
      {...props}
    />
  )
})

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-9 min-w-0 rounded-lg bg-input px-2 text-[0.88rem] text-fg ring-1 ring-line outline-none focus:ring-2 focus:ring-accent/60',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  )
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-lg"
    >
      <span
        aria-hidden="true"
        className={cn('relative h-5 w-9 rounded-full transition', checked ? 'bg-accent' : 'bg-line-strong')}
      >
        <span
          className={cn(
            'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all',
            checked ? 'left-[18px]' : 'left-0.5',
          )}
        />
      </span>
    </button>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="inline-flex rounded-lg bg-input p-0.5 ring-1 ring-line">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-7 rounded-md px-3 text-[0.82rem] font-medium transition',
            value === option.value ? 'bg-accent text-accent-fg shadow' : 'text-muted hover:text-fg',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Centered message used when a view has nothing to show, optionally with a call to action. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode
  title: string
  hint?: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <div className="text-faint">{icon}</div>
      <div className="text-[0.92rem] font-medium text-muted">{title}</div>
      {hint && <div className="max-w-72 text-[0.8rem] text-faint">{hint}</div>}
      {action && (
        <Button variant="primary" className="mt-2" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}
