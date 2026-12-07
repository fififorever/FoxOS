import assert from 'node:assert/strict'
import { test } from 'node:test'
import { APP_CATALOG, accountCanUseApp, appDestination } from '../shared/apps'
import { registerApps, setAppAvailability, launchIdForSearch } from '../src/os/apps/registry'
import type { AppDefinition } from '../src/os/apps/types'
import { initStorage } from '../src/os/storage'
import { kvFlush, kvSet } from '../src/os/kv'
import { useSettings } from '../src/os/settings/store'

test('saved work, shortcuts, searches, and unsaved guards survive consolidation without granting access', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  globalThis.fetch = async (input) =>
    String(input) === '/api/health' ? Response.json({ ok: true }) : Response.json([])
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerWidth: 1440, innerHeight: 1000 } })
  try {
    await initStorage()
    const { useWindows, setCloseGuard } = await import('../src/os/windows/store')
    registerApps(
      Object.values(APP_CATALOG).map(
        (app) =>
          ({
            ...app,
            hidden: !!appDestination(app.id),
            component: () => null,
            icon: () => null,
            description: '',
            tint: '#ff7a3d',
            defaultSize: { width: 900, height: 650 },
            minSize: { width: 360, height: 320 },
            singleInstance: app.id !== 'files',
          }) as unknown as AppDefinition,
      ),
    )
    let disabled: string[] = []
    setAppAvailability((app) => accountCanUseApp({ role: 'user', disabledApps: disabled }, app.id))

    kvSet('settings', {
      pinnedApps: ['notes', 'journal', 'projects', 'files'],
      desktopShortcuts: ['app:notes', 'app:journal', 'path:/Documents'],
      userName: 'Existing user',
    })
    useSettings.getState().load()
    assert.deepEqual(useSettings.getState().settings.pinnedApps, ['notebook', 'planner', 'files'])
    assert.deepEqual(useSettings.getState().settings.desktopShortcuts, ['app:notebook', 'path:/Documents'])
    assert.equal(useSettings.getState().settings.userName, 'Existing user')

    const bounds = { x: 30, y: 30, width: 900, height: 650 }
    kvSet('session.windows', [
      {
        appId: 'notes',
        title: 'My note · Notes',
        params: { noteId: 'note-2' },
        bounds,
        mode: 'normal',
        minimized: false,
      },
      {
        appId: 'journal',
        title: 'My day · Journal',
        params: { id: 'entry-9' },
        bounds,
        mode: 'normal',
        minimized: false,
      },
      {
        appId: 'editor',
        title: 'Packing list',
        params: { path: '/Documents/packing.txt' },
        bounds,
        mode: 'normal',
        minimized: true,
      },
    ])
    useWindows.getState().restoreSession()
    const windows = useWindows.getState().windows
    assert.deepEqual(
      windows.map((win) => win.appId),
      ['notebook', 'notebook', 'files'],
    )
    assert.equal(windows[0].params.noteId, 'note-2')
    assert.equal(windows[1].params.id, 'entry-9', 'a second legacy window must keep its record and section')
    assert.equal(windows[1].params.section, 'journal')
    assert.equal(windows[2].params.path, '/Documents/packing.txt')
    assert.equal(windows[2].minimized, true)

    const noteWindow = windows[0]
    setCloseGuard(noteWindow.id, () => false)
    useWindows.getState().launch('journal', { id: 'entry-10' })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(
      useWindows.getState().windows[0].params.section,
      'notes',
      'declining must preserve the existing editor',
    )
    setCloseGuard(noteWindow.id, () => true)
    useWindows.getState().launch('journal', { id: 'entry-10' })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(useWindows.getState().windows[0].params.section, 'journal')
    assert.equal(useWindows.getState().windows[0].params.id, 'entry-10')
    assert.equal(
      useWindows.getState().windows[0].params.noteId,
      undefined,
      'navigation must not carry another section’s selection',
    )

    assert.equal(launchIdForSearch('notebook', 'journal'), 'journal')
    assert.equal(launchIdForSearch('memories', 'time capsule'), 'capsules')
    assert.equal(launchIdForSearch('settings', 'system monitor'), 'monitor')
    disabled = ['journal']
    assert.equal(useWindows.getState().launch('journal', { id: 'private-entry' }), null)
    assert.equal(launchIdForSearch('notebook', 'journal'), 'notebook')
    disabled = ['notebook']
    assert.equal(useWindows.getState().launch('notes', { noteId: 'private-note' }), null)
    useWindows.getState().restoreSession()
    assert.deepEqual(
      useWindows.getState().windows.map((win) => win.appId),
      ['files'],
    )
    useWindows.getState().closeAll()
    await kvFlush()
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
