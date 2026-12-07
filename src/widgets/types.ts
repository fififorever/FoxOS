import type { ComponentType, LazyExoticComponent } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { IntegrationCapability } from '@shared/widgets'

export type WidgetCategory = 'Basics' | 'Info' | 'Media' | 'FoxOS' | 'Homelab'

export type CellSize = { w: number; h: number }

export type WidgetProps<O> = {
  id: string
  options: O
  /** Size in cells and in pixels. */
  size: CellSize & { width: number; height: number }
  /** Edit mode on the desktop: widgets should not react to clicks. */
  editing: boolean
  setOptions: (patch: Partial<O>) => void
}

export type Choice = { value: string; label: string }

type Base<O> = { key: keyof O & string; label: string; hint?: string; hidden?: (options: O) => boolean }

/** One field in a widget's settings form. The form in the Widgets app is built from these. */
export type OptionSpec<O> = Base<O> &
  (
    | { type: 'text'; placeholder?: string }
    | { type: 'textarea'; placeholder?: string; rows?: number }
    | { type: 'number'; min?: number; max?: number; step?: number }
    | { type: 'switch' }
    | { type: 'select'; choices: Choice[] }
    /** Choices fetched when the form opens (e.g. Gitea repositories). */
    | { type: 'dynamic-select'; load: () => Promise<Choice[]>; empty?: string }
    | { type: 'datetime' }
    | { type: 'timezone' }
    | { type: 'location' }
    /** A list of { label, url } pairs. */
    | { type: 'links'; urlPlaceholder?: string }
    /** A list of URLs. */
    | { type: 'urls'; placeholder?: string }
    | { type: 'integration'; capability: IntegrationCapability }
  )

export type WidgetDefinition<O extends object> = {
  kind: string
  name: string
  description: string
  icon: LucideIcon
  category: WidgetCategory
  defaultSize: CellSize
  minSize: CellSize
  maxSize?: CellSize
  /** No card behind the widget (e.g. the Fox companion). */
  frameless?: boolean
  /** Needs the FoxOS API server; shows a notice in local browser mode. */
  needsServer?: boolean
  /** The widget inherits this application's account access policy. */
  appId?: string
  defaults: O
  options: OptionSpec<O>[]
  component: LazyExoticComponent<ComponentType<WidgetProps<O>>>
}

/** The registry holds widgets with different option shapes. */
export type AnyWidgetDefinition = WidgetDefinition<any>

/** Identity helper that keeps a definition's options type-checked against its defaults. */
export const defineWidget = <O extends object>(definition: WidgetDefinition<O>): AnyWidgetDefinition => definition
