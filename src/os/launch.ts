import { appsThatOpen, getApp, isAppAvailable } from './apps/registry'
import { categoryOf } from './fs/mime'
import { fs } from './fs/service'
import { notify } from './notifications/store'
import { getSettings } from './settings/store'
import { useWindows } from './windows/store'

export function launchApp(appId: string, params?: Record<string, string>) {
  return useWindows.getState().launch(appId, params)
}

/** Opens a path the way double-clicking it would: folders in Files, files in their default app. */
export function openPath(path: string): void {
  const entry = fs.stat(path)
  if (!entry) {
    notify({ title: 'Not found', message: path, tone: 'error' })
    return
  }
  if (entry.kind === 'dir') {
    launchApp('files', { path })
    return
  }
  const category = categoryOf(entry.mime)
  const preferred = getSettings().defaultApps[category]
  const preferredApp = preferred ? getApp(preferred) : undefined
  const appId = preferredApp && isAppAvailable(preferredApp) ? preferred : appsThatOpen(category)[0]?.id
  if (!appId || !getApp(appId)) {
    notify({
      title: 'No application',
      message: `FoxOS has no app that opens "${entry.name}".`,
      icon: 'files',
      tone: 'error',
    })
    return
  }
  launchApp(appId, { path })
}

export function openWith(appId: string, path: string): void {
  launchApp(appId, { path })
}
