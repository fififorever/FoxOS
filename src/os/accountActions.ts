import { PASSWORD_MIN_LENGTH } from '@shared/auth'
import { useAccount, changePassword, signOut } from './auth'
import { notify } from './notifications/store'
import { dialogs } from './ui/dialogs'

/** Walks the user through changing their password with system dialogs. */
export async function changePasswordInteractive(): Promise<void> {
  const current = await dialogs.prompt('Change password', {
    message: 'Enter your current password.',
    secret: true,
    confirmLabel: 'Next',
  })
  if (!current) return
  const next = await dialogs.prompt('New password', {
    message: `At least ${PASSWORD_MIN_LENGTH} characters.`,
    secret: true,
    confirmLabel: 'Next',
  })
  if (!next) return
  const repeat = await dialogs.prompt('Confirm new password', { secret: true, confirmLabel: 'Change password' })
  if (repeat === null) return
  if (repeat !== next) {
    notify({
      title: 'Password not changed',
      message: 'The new passwords did not match.',
      tone: 'error',
      icon: 'settings',
    })
    return
  }
  try {
    await changePassword(current, next)
    useAccount.setState((s) => ({ user: s.user ? { ...s.user, mustChangePassword: false } : null }))
    notify({
      title: 'Password changed',
      message: 'Other devices have been signed out.',
      tone: 'success',
      icon: 'settings',
    })
  } catch (error) {
    notify({
      title: 'Password not changed',
      message: error instanceof Error ? error.message : String(error),
      tone: 'error',
      icon: 'settings',
    })
  }
}

export async function signOutInteractive(): Promise<void> {
  const ok = await dialogs.confirm('Sign out of FoxOS?', {
    message: 'Your work is saved. Open windows will be restored when you sign back in.',
    confirmLabel: 'Sign out',
  })
  if (ok) await signOut()
}
