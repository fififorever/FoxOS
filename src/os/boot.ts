import type { AuthStatus } from '@shared/auth'
import { ApiError, onUnauthorized } from './api'
import { getAuthStatus, useAccount } from './auth'
import { useIconPositions } from './desktop/iconPositions'
import { fs } from './fs/service'
import { loadKv } from './kv'
import { useNotes } from './notes/store'
import { notify } from './notifications/store'
import { useSettings } from './settings/store'
import { initStorage, onStorageError, storage } from './storage'
import { initializeIds } from '@/lib/id'
import { useWindows, startSessionPersistence } from './windows/store'
import { isMobileLayout } from './device'

export type BootStep = { label: string; run: () => Promise<void> | void }

/**
 * Picks the storage backend and checks for a session. With MariaDB a signed-in account is
 * required before any data loads; local IndexedDB mode has no accounts.
 */
export async function connect(): Promise<{ signIn: AuthStatus | null }> {
  const driver = await initStorage()
  if (driver.backend !== 'mariadb') return { signIn: null }
  const status = await getAuthStatus()
  if (!status.user) return { signIn: status }
  useAccount.setState({ user: status.user })
  return { signIn: null }
}

/** The real boot sequence after sign-in: every step does actual work before the desktop appears. */
export const BOOT_STEPS: BootStep[] = [
  {
    label: 'Preparing identifiers',
    run: async () => {
      if (storage().backend === 'mariadb') await initializeIds()
    },
  },
  {
    label: 'Loading preferences',
    run: async () => {
      await loadKv()
      useSettings.getState().load()
      // With accounts, the account name is the user name everywhere (launcher, terminal prompt).
      const user = useAccount.getState().user
      if (user) useSettings.setState((s) => ({ settings: { ...s.settings, userName: user.username } }))
      useIconPositions.getState().load()
    },
  },
  { label: 'Mounting filesystem', run: () => fs.load() },
  { label: 'Loading notes', run: () => useNotes.getState().load() },
  {
    label: 'Restoring session',
    run: () => {
      // The saved window session belongs to the desktop. On a phone it is neither restored nor
      // overwritten, so using FoxOS on mobile never disturbs the desktop's open windows.
      if (isMobileLayout()) return
      if (useSettings.getState().settings.restoreSession) useWindows.getState().restoreSession()
      startSessionPersistence()
    },
  },
]

let reportedStorageError = false
let reportedSignOut = false

/** Notifications that should appear once the desktop is visible. */
export function afterBoot() {
  onUnauthorized(() => {
    if (reportedSignOut) return
    reportedSignOut = true
    notify({
      title: 'You have been signed out',
      message: 'Your session ended, so changes can no longer be saved. Sign in again to continue.',
      tone: 'error',
      duration: 0,
      action: { label: 'Sign in', run: () => location.reload() },
    })
  })
  onStorageError((error) => {
    console.error(error)
    if (reportedStorageError || (error instanceof ApiError && error.status === 401)) return
    reportedStorageError = true
    notify({
      title: 'Storage error',
      message: 'A change could not be saved. Check that the FoxOS API server is running.',
      tone: 'error',
      duration: 0,
    })
  })
}
