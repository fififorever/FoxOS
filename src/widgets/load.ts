import { lazy, type ComponentType } from 'react'
import type { WidgetProps } from './types'

/** Lazy-loads a widget component (a named export), so its code is fetched only once it is on the desktop. */
export function load<O, K extends string>(loader: () => Promise<Record<K, ComponentType<WidgetProps<O>>>>, name: K) {
  return lazy(() => loader().then((module) => ({ default: module[name] })))
}
