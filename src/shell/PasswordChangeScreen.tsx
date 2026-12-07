import { useState } from 'react'
import { PASSWORD_MIN_LENGTH, validateNewCredentials, type PublicUser } from '@shared/auth'
import { changePassword, useAccount } from '@/os/auth'
import { apiRequest } from '@/os/api'
import { FoxLogo } from './FoxLogo'

/** Required password changes happen before loading account data or mounting any app. */
export function PasswordChangeScreen({ user, onChanged }: { user: PublicUser; onChanged: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input =
    'h-11 w-full rounded-xl bg-white/5 px-3 text-white ring-1 ring-white/15 outline-none focus:ring-[#ff7a3d]'
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#171923] p-6 text-white">
      <form
        className="w-full max-w-sm space-y-4"
        onSubmit={async (event) => {
          event.preventDefault()
          setError(null)
          const invalid = validateNewCredentials(user.username, next)
          if (invalid) return setError(invalid)
          if (next !== repeat) return setError('The new passwords do not match.')
          setBusy(true)
          try {
            await changePassword(current, next)
            useAccount.setState({ user: { ...user, mustChangePassword: false } })
            onChanged()
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <FoxLogo className="h-12 w-12" />
        <h1 className="text-2xl font-semibold">Choose a new password</h1>
        <p className="text-sm text-white/65">
          A superuser requires a password change for {user.username}. Update it to continue.
        </p>
        <fieldset disabled={busy} className="space-y-3 disabled:opacity-60">
          <label className="block space-y-1 text-sm">
            <span>Current or temporary password</span>
            <input
              autoFocus
              required
              type="password"
              autoComplete="current-password"
              className={input}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>New password</span>
            <input
              required
              minLength={PASSWORD_MIN_LENGTH}
              type="password"
              autoComplete="new-password"
              className={input}
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>Repeat new password</span>
            <input
              required
              type="password"
              autoComplete="new-password"
              className={input}
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}
          <button type="submit" className="h-11 w-full rounded-xl bg-[#ff7a3d] font-semibold text-[#171923]">
            {busy ? 'Updating...' : 'Update password and continue'}
          </button>
          <button
            type="button"
            className="w-full text-sm text-white/65"
            onClick={async () => {
              setBusy(true)
              try {
                await apiRequest('/auth/logout', { method: 'POST' })
                location.reload()
              } catch (e) {
                setError((e as Error).message)
                setBusy(false)
              }
            }}
          >
            Sign out
          </button>
        </fieldset>
      </form>
    </main>
  )
}
