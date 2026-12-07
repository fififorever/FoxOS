import { useState, type FormEvent } from 'react'
import { ArrowRight, Loader2 } from 'lucide-react'
import { PASSWORD_MIN_LENGTH, validateNewCredentials, type AuthStatus, type PublicUser } from '@shared/auth'
import { register, signIn } from '@/os/auth'
import { wallpaperBackground } from '@/os/settings/wallpapers'
import { FoxLogo } from './FoxLogo'
import { useNow } from '@/lib/useNow'
import { AboutFoxOS } from './AboutFoxOS'

type Mode = 'signin' | 'register'

const inputClass =
  'h-11 w-full rounded-xl bg-white/[0.06] px-3.5 text-[0.95rem] text-[#e9eaf0] ring-1 ring-white/10 outline-none placeholder:text-[#6c7182] focus:ring-2 focus:ring-[#ff7a3d]/70'

/**
 * The FoxOS greeter. Shown before boot when the API server is available but nobody is signed in.
 * Rendered before the theme manager runs, so it uses fixed colors instead of theme tokens.
 */
export function SignInScreen({ status, onSignedIn }: { status: AuthStatus; onSignedIn: (user: PublicUser) => void }) {
  const [mode, setMode] = useState<Mode>(status.setupRequired ? 'register' : 'signin')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const now = useNow()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const name = username.trim().toLowerCase()
    if (mode === 'register') {
      const invalid = validateNewCredentials(name, password)
      if (invalid) return setError(invalid)
      if (password !== confirm) return setError('The passwords do not match.')
    }
    setPending(true)
    try {
      const user = await (mode === 'register' ? register(name, password) : signIn(name, password))
      onSignedIn(user)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setPending(false)
    }
  }

  const switchMode = (next: Mode) => {
    setMode(next)
    setError(null)
    setPassword('')
    setConfirm('')
  }

  const heading = status.setupRequired
    ? 'Set up FoxOS Lite'
    : mode === 'register'
      ? 'Create an account'
      : 'Welcome back'
  const subheading = status.setupRequired
    ? 'Create the first account. It is a superuser: it manages this FoxOS Lite server and its other accounts.'
    : mode === 'register'
      ? 'Each account gets its own private desktop.'
      : 'Sign in to continue to your desktop.'

  return (
    <div
      className="animate-fade-in grid h-full grid-rows-[minmax(min-content,1.2fr)_auto_minmax(4rem,0.8fr)] justify-items-center overflow-y-auto px-4 text-[#e9eaf0]"
      style={{ background: wallpaperBackground('ember', null) }}
    >
      <div className="self-center py-5 text-center select-none">
        <div className="text-[clamp(2.5rem,9vh,4.5rem)] leading-none font-extralight tracking-tight tabular-nums">
          {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
        </div>
        <div className="mt-2 text-[1rem] text-[#a0a4b3]">
          {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>
      </div>

      <form
        onSubmit={submit}
        className="animate-slide-up w-full max-w-[360px] rounded-3xl bg-[#15171e]/80 p-7 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.7)] ring-1 ring-white/10 backdrop-blur-xl"
      >
        <div className="mb-5 flex flex-col items-center text-center">
          <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff7a3d]/15 text-[#ff7a3d]">
            <FoxLogo size={32} />
          </span>
          <h1 className="text-[1.25rem] font-semibold">{heading}</h1>
          <p className="mt-1 text-[0.84rem] text-[#8b90a0]">{subheading}</p>
        </div>

        <div className="space-y-2.5">
          <input
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            aria-label="Username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            className={inputClass}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'register' ? `Password (at least ${PASSWORD_MIN_LENGTH} characters)` : 'Password'}
            aria-label="Password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            className={inputClass}
          />
          {mode === 'register' && (
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Confirm password"
              aria-label="Confirm password"
              autoComplete="new-password"
              className={inputClass}
            />
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-[0.82rem] text-red-300 ring-1 ring-red-500/20"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={pending || !username || !password}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff7a3d] font-medium text-[#111317] transition hover:brightness-110 disabled:opacity-50"
        >
          {pending ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} />}
          {mode === 'register' ? (status.setupRequired ? 'Create first account' : 'Create account') : 'Sign in'}
        </button>

        {!status.setupRequired && status.signupAllowed && (
          <button
            type="button"
            onClick={() => switchMode(mode === 'signin' ? 'register' : 'signin')}
            className="mt-3 w-full text-center text-[0.82rem] text-[#a0a4b3] hover:text-[#e9eaf0]"
          >
            {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </button>
        )}
      </form>
      <AboutFoxOS />
    </div>
  )
}
