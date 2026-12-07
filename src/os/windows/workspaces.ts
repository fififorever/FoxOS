import { kvGet, kvSet } from '../kv'
import { getApp, isAppAvailable } from '../apps/registry'
import { useWindows, type PersistedWindow } from './store'
import { dialogs } from '../ui/dialogs'

export type Workspace = { name: string; windows: PersistedWindow[] }
const key = 'desktop.workspaces'
export const workspaces = () => kvGet<Workspace[]>(key, [])

export async function saveWorkspace() {
  const windows = useWindows.getState().windows
  if (!windows.length) return
  const name = (
    await dialogs.prompt('Save desktop workspace', {
      message: 'Save these windows, their positions and open records.',
      defaultValue: 'Build',
    })
  )?.trim()
  if (!name) return
  if (workspaces().some((w) => w.name === name) && !(await dialogs.confirm(`Replace workspace “${name}”?`))) return
  const saved = [...windows]
    .sort((a, b) => a.z - b.z)
    .map(({ appId, bounds, mode, minimized, params, title }) => ({ appId, bounds, mode, minimized, params, title }))
  kvSet(key, [...workspaces().filter((w) => w.name !== name), { name, windows: saved }])
}

export function openWorkspace(workspace: Workspace) {
  const manager = useWindows.getState()
  const used = new Set<string>()
  // Keep existing work mounted: switching must never discard unsaved edits.
  for (const saved of workspace.windows) {
    const app = getApp(saved.appId)
    if (!app || !isAppAvailable(app)) continue
    const sameParams = (params: typeof saved.params) =>
      JSON.stringify(
        Object.entries(params)
          .filter(([, value]) => value !== undefined)
          .sort(([a], [b]) => a.localeCompare(b)),
      )
    const existing = useWindows
      .getState()
      .windows.find(
        (w) => !used.has(w.id) && w.appId === saved.appId && sameParams(w.params) === sameParams(saved.params),
      )
    const id = existing?.id ?? manager.launch(saved.appId, saved.params)
    if (!id) continue
    used.add(id)
    manager.focus(id)
    manager.setBounds(id, saved.bounds)
    manager.setMode(id, saved.mode)
    if (saved.minimized) manager.minimize(id)
  }
}

export async function deleteWorkspace() {
  const selected = await dialogs.pick(
    'Delete workspace',
    workspaces().map((w) => ({ id: w.name, label: w.name })),
  )
  if (selected?.length)
    kvSet(
      key,
      workspaces().filter((w) => !selected.includes(w.name)),
    )
}
