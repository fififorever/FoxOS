import type { ComponentType, LazyExoticComponent } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { FileCategory } from '../fs/types'
import type { AppCategory, AppId } from '@shared/apps'
export type { AppCategory } from '@shared/apps'

/** Arbitrary JSON-serializable launch parameters (e.g. a path to open). Persisted with the session. */
export type AppParams = Record<string, string | number | boolean | null | undefined>

export type AppProps = {
  windowId: string
  params: AppParams
}

export type Size = { width: number; height: number }

export type AppDefinition = {
  id: AppId
  name: string
  description: string
  icon: LucideIcon
  /** Tile color used for the app's icon everywhere in the shell. */
  tint: string
  category: AppCategory
  defaultSize: Size
  minSize: Size
  /** Usually React.lazy(...) so the app's code loads only when its window first opens. */
  component: ComponentType<AppProps> | LazyExoticComponent<ComponentType<AppProps>>
  /** Re-launching focuses the existing window instead of opening another. */
  singleInstance?: boolean
  /** Hidden apps (e.g. Properties) are launched by the OS but not listed in the launcher. */
  hidden?: boolean
  /** File categories this app can open; the file is passed as params.path. */
  opens?: FileCategory[]
  keywords?: string[]
  /** Clears data owned by this app (Settings > Applications). */
  resetData?: () => Promise<void>
}
