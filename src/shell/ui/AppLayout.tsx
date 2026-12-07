import { createContext, useContext, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/format'
import { AppTitleContext, useWindowTitle } from '@/os/windows/context'
import { AppIcon } from './AppIcon'

export type AppSection<T extends string = string> = {
  id: T
  label: string
  icon: LucideIcon
  description?: string
  group?: string
}

const LayoutContext = createContext(false)
export const useEmbeddedApp = () => useContext(LayoutContext)

/** One navigation and content contract for every sectioned app, at every window size. */
export function AppLayout<T extends string>({
  appId,
  name,
  sections,
  value,
  onChange,
  children,
  actions,
  footer,
}: {
  appId: string
  name: string
  sections: readonly AppSection<T>[]
  value: T
  onChange: (id: T) => void
  children: ReactNode
  actions?: ReactNode
  footer?: ReactNode
}) {
  const embedded = useEmbeddedApp()
  const current = sections.find((section) => section.id === value)
  const panelId = useId()
  const navRef = useRef<HTMLElement>(null)
  useWindowTitle(`${name}${current ? ` · ${current.label}` : ''}`)

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = [...(navRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
    buttons[next]?.focus()
  }

  return (
    <div className="fx-workspace" data-embedded={embedded || undefined}>
      <aside className="fx-workspace-sidebar">
        <div className="fx-workspace-brand">
          <AppIcon appId={appId} size={32} />
          <div>
            <span className="fx-workspace-eyebrow">Your personal space</span>
            <h2>{name}</h2>
          </div>
        </div>
        <nav ref={navRef} aria-label={`${name} sections`} onKeyDown={onKeyDown} className="fx-workspace-nav">
          {sections.map((section, index) => (
            <div key={section.id}>
              {section.group && sections[index - 1]?.group !== section.group && (
                <p className="fx-workspace-group">{section.group}</p>
              )}
              <button
                type="button"
                aria-current={value === section.id ? 'page' : undefined}
                aria-controls={panelId}
                onClick={() => onChange(section.id)}
                className={cn('fx-workspace-link', value === section.id && 'is-active')}
              >
                <section.icon size={18} aria-hidden="true" />
                <span>{section.label}</span>
              </button>
            </div>
          ))}
        </nav>
        {footer && <div className="fx-workspace-footer">{footer}</div>}
      </aside>
      <div className="fx-workspace-main">
        <div className="fx-workspace-compact-nav">
          <label className="fx-workspace-select">
            {current && <current.icon size={18} aria-hidden="true" />}
            <span className="sr-only">{name} section</span>
            <select
              aria-label={`${name} section`}
              aria-controls={panelId}
              value={value}
              onChange={(event) => onChange(event.target.value as T)}
            >
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.group ? `${section.group} / ` : ''}
                  {section.label}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
          {embedded && actions}
        </div>
        {!embedded && (
          <header className="fx-workspace-header">
            <div className="min-w-0">
              <h1>{current?.label ?? name}</h1>
              {current?.description && <p>{current.description}</p>}
            </div>
            {actions && <div className="fx-workspace-actions">{actions}</div>}
          </header>
        )}
        <div
          id={panelId}
          className="fx-workspace-content @container/app"
          role="region"
          aria-label={current?.label ?? name}
        >
          <LayoutContext.Provider value={true}>
            <AppTitleContext.Provider value={embedded ? null : name}>{children}</AppTitleContext.Provider>
          </LayoutContext.Provider>
        </div>
      </div>
    </div>
  )
}
