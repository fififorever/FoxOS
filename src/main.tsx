import { createRoot } from 'react-dom/client'
import { apps } from '@/apps'
import { registerApps, setAppAvailability } from '@/os/apps/registry'
import { useAccount } from '@/os/auth'
import { accountCanUseApp } from '@shared/apps'
import { getApp } from '@/os/apps/registry'
import { useWindows } from '@/os/windows/store'
import '@/os/personal/search'
import '@/os/care/search'
import { App } from './App'
import './index.css'

registerApps(apps)
// Launchers, shortcuts, and window restoration all use the server-resolved account policy.
setAppAvailability((app) => accountCanUseApp(useAccount.getState().user, app.id))
useAccount.subscribe(() => {
  const wm = useWindows.getState()
  for (const win of wm.windows) {
    if (!accountCanUseApp(useAccount.getState().user, win.appId) || !getApp(win.appId)) wm.close(win.id)
  }
})

createRoot(document.getElementById('root')!).render(<App />)
