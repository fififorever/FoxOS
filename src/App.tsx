import { useEffect, useState } from 'react'
import type { AuthStatus, PublicUser } from '@shared/auth'
import { useAccount } from '@/os/auth'
import { BOOT_STEPS, connect } from '@/os/boot'
import { BootScreen } from '@/shell/BootScreen'
import { SignInScreen } from '@/shell/SignInScreen'
import { Shell } from '@/shell/Shell'
import { PasswordChangeScreen } from '@/shell/PasswordChangeScreen'

type Phase =
  | { kind: 'connecting' }
  | { kind: 'signin'; status: AuthStatus }
  | { kind: 'password'; user: PublicUser }
  | { kind: 'booting'; step: number }
  | { kind: 'ready' }
  | { kind: 'error'; message: string }

const TOTAL_STEPS = BOOT_STEPS.length + 1

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: 'connecting' })

  const boot = async () => {
    const user = useAccount.getState().user
    if (user?.mustChangePassword) {
      setPhase({ kind: 'password', user })
      return
    }
    try {
      for (let i = 0; i < BOOT_STEPS.length; i++) {
        setPhase({ kind: 'booting', step: i })
        await BOOT_STEPS[i].run()
      }
      setPhase({ kind: 'ready' })
    } catch (e) {
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }

  useEffect(() => {
    void connect()
      .then(({ signIn }) => (signIn ? setPhase({ kind: 'signin', status: signIn }) : boot()))
      .catch((e) => setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) }))
  }, [])

  const onSignedIn = (user: PublicUser) => {
    useAccount.setState({ user })
    void boot()
  }

  switch (phase.kind) {
    case 'connecting':
      return <BootScreen step={0} total={TOTAL_STEPS} label="Connecting to storage" />
    case 'signin':
      return <SignInScreen status={phase.status} onSignedIn={onSignedIn} />
    case 'password':
      return <PasswordChangeScreen user={phase.user} onChanged={() => void boot()} />
    case 'booting':
      return <BootScreen step={phase.step + 1} total={TOTAL_STEPS} label={BOOT_STEPS[phase.step].label} />
    case 'error':
      return <BootScreen step={0} total={TOTAL_STEPS} label="" error={phase.message} />
    case 'ready':
      return <Shell />
  }
}
