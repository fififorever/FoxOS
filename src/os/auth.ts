import { create } from 'zustand'
import type { AuthStatus, PublicUser } from '@shared/auth'
import { apiRequest } from './api'
import { flushEverything } from './flush'
import { accountCanUseApp } from '@shared/apps'
import { useSettings } from './settings/store'

/** The signed-in account. Null in local (IndexedDB) mode, where there are no accounts. */
export const useAccount = create<{ user: PublicUser | null }>(() => ({ user: null }))

export const getAuthStatus = () => apiRequest<AuthStatus>('/auth/status')
export const canUseApp = (id: string) => accountCanUseApp(useAccount.getState().user, id)

/** Receive permission and role changes in existing sessions without a page reload. */
export function startAccountRefresh(): () => void {
  if (!useAccount.getState().user) return () => undefined
  let loading = false
  let stopped = false
  const refresh = async () => {
    if (loading || document.hidden) return
    loading = true
    const before = useAccount.getState().user
    try {
      const { user } = await getAuthStatus()
      // A policy save may have already replaced this account snapshot.
      if (stopped || useAccount.getState().user !== before) return
      if (!user) {
        location.reload()
        return
      }
      if (JSON.stringify(before) !== JSON.stringify(user)) useAccount.setState({ user })
      if (before?.username !== user.username)
        useSettings.setState((s) => ({ settings: { ...s.settings, userName: user.username } }))
    } catch (error) {
      console.error('Could not refresh account access', error)
    } finally {
      loading = false
    }
  }
  const timer = setInterval(() => void refresh(), 30_000)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    stopped = true
    clearInterval(timer)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}

export const signIn = (username: string, password: string) =>
  apiRequest<PublicUser>('/auth/login', { method: 'POST', json: { username, password } })

export const register = (username: string, password: string) =>
  apiRequest<PublicUser>('/auth/register', { method: 'POST', json: { username, password } })

export const changePassword = (current: string, next: string) =>
  apiRequest<void>('/auth/password', { method: 'POST', json: { current, next } })

/** Saves anything pending, ends the session and returns to the sign-in screen. */
export async function signOut(): Promise<void> {
  await flushEverything()
  await apiRequest<void>('/auth/logout', { method: 'POST' })
  location.reload()
}
