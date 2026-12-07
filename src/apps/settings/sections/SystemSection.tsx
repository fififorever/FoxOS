import { useEffect, useState } from 'react'
import { KeyRound, LogOut } from 'lucide-react'
import type { StorageUsage } from '@shared/storage'
import { changePasswordInteractive, signOutInteractive } from '@/os/accountActions'
import { useAccount } from '@/os/auth'
import { setLayoutPreference, useLayoutPreference, type LayoutPreference } from '@/os/device'
import { fs } from '@/os/fs/service'
import { notify } from '@/os/notifications/store'
import { useNotes } from '@/os/notes/store'
import { useSettings } from '@/os/settings/store'
import { SHORTCUTS } from '@/os/shortcuts'
import { storage } from '@/os/storage'
import { FOXOS_CODENAME, FOXOS_VERSION, SESSION_START } from '@/os/system'
import { formatBytes, formatDuration } from '@/lib/format'
import { FoxLogo } from '@/shell/FoxLogo'
import { Button, Select, Switch, TextInput } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

function browserName(ua: string) {
  if (/Edg\//.test(ua)) return 'Microsoft Edge'
  if (/OPR\//.test(ua)) return 'Opera'
  if (/Firefox\//.test(ua)) return 'Firefox'
  if (/Chrome\//.test(ua)) return 'Chrome'
  if (/Safari\//.test(ua)) return 'Safari'
  return 'Unknown browser'
}

export function SystemSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  const layout = useLayoutPreference()
  const notes = useNotes((s) => s.notes.length)
  const account = useAccount((s) => s.user)
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [name, setName] = useState(settings.userName)
  const driver = storage()
  const stats = fs.stats()

  useEffect(() => {
    void driver
      .usage()
      .then(setUsage)
      .catch(() => setUsage({ usedBytes: null, quotaBytes: null }))
    void navigator.storage?.persisted?.().then(setPersisted)
  }, [driver])

  const requestPersistence = async () => {
    const granted = (await navigator.storage?.persist?.()) ?? false
    setPersisted(granted)
    notify({
      title: granted ? 'Storage is now persistent' : 'Request declined',
      message: granted
        ? 'The browser will not evict FoxOS data under storage pressure.'
        : 'The browser decided not to grant persistent storage.',
      icon: 'settings',
    })
  }

  const commitName = () => {
    const clean =
      name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '') || 'fox'
    setName(clean)
    update({ userName: clean })
  }

  return (
    <>
      <div className="mb-6 flex items-center gap-4 rounded-2xl border border-line bg-hover/40 p-5">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/15 text-accent">
          <FoxLogo size={40} />
        </span>
        <div>
          <div className="text-[1.2rem] font-semibold">FoxOS</div>
          <div className="text-[0.82rem] text-muted">
            Version {FOXOS_VERSION} "{FOXOS_CODENAME}"
          </div>
          <div className="text-[0.76rem] text-faint">Session uptime {formatDuration(Date.now() - SESSION_START)}</div>
        </div>
      </div>

      <Group title="User">
        {account ? (
          <Row
            label={`Signed in as ${account.username}`}
            hint={`Account created ${new Date(account.createdAt).toLocaleDateString()}`}
          >
            <Button onClick={() => void changePasswordInteractive()}>
              <KeyRound size={14} /> Change password
            </Button>
            <Button onClick={() => void signOutInteractive()}>
              <LogOut size={14} /> Sign out
            </Button>
          </Row>
        ) : (
          <Row label="User name" hint="Local mode has no accounts. Shown in the launcher and terminal prompt.">
            <TextInput
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === 'Enter' && commitName()}
              className="w-40"
            />
          </Row>
        )}
        <Row label="24-hour clock">
          <Switch
            label="24-hour clock"
            checked={settings.use24HourClock}
            onChange={(use24HourClock) => update({ use24HourClock })}
          />
        </Row>
        <Row label="Restore windows on startup" hint="Reopen the apps you had open last time">
          <Switch
            label="Restore session"
            checked={settings.restoreSession}
            onChange={(restoreSession) => update({ restoreSession })}
          />
        </Row>
        <Row label="Do not disturb" hint="Notifications go to the notification center without popping up">
          <Switch
            label="Do not disturb"
            checked={settings.doNotDisturb}
            onChange={(doNotDisturb) => update({ doNotDisturb })}
          />
        </Row>
        <Row
          label="Layout on this device"
          hint="Automatic uses the phone layout on small touch screens. Only affects this browser; FoxOS reloads to switch."
        >
          <Select
            value={layout}
            onChange={(e) => {
              setLayoutPreference(e.target.value as LayoutPreference)
              location.reload()
            }}
          >
            <option value="auto">Automatic</option>
            <option value="desktop">Desktop</option>
            <option value="mobile">Phone</option>
          </Select>
        </Row>
      </Group>

      <Group title="Storage">
        <Row label="Backend">
          <span className="text-[0.82rem] text-muted">{driver.description}</span>
        </Row>
        <Row
          label="Space used"
          hint={
            driver.backend === 'mariadb'
              ? 'Size of FoxOS tables in MariaDB'
              : 'Everything this site stores in the browser'
          }
        >
          <span className="text-[0.82rem] text-muted tabular-nums">
            {usage ? formatBytes(usage.usedBytes) : 'Measuring…'}
            {usage?.quotaBytes ? ` of ${formatBytes(usage.quotaBytes)}` : ''}
          </span>
        </Row>
        <Row label="Contents">
          <span className="text-[0.82rem] text-muted">
            {stats.files} files · {stats.dirs} folders · {notes} notes
          </span>
        </Row>
        {driver.backend === 'indexeddb' && (
          <Row label="Persistent storage" hint="Asks the browser not to evict FoxOS data when disk space runs low">
            {persisted ? (
              <span className="text-[0.82rem] text-emerald-400">Granted</span>
            ) : (
              <Button onClick={() => void requestPersistence()}>Request</Button>
            )}
          </Row>
        )}
      </Group>

      <Group title="Browser">
        <Row label="Browser">
          <span className="text-[0.82rem] text-muted">{browserName(navigator.userAgent)}</span>
        </Row>
        <Row label="Language">
          <span className="text-[0.82rem] text-muted">{navigator.language}</span>
        </Row>
        <Row label="Screen">
          <span className="text-[0.82rem] text-muted tabular-nums">
            {screen.width}×{screen.height} @ {window.devicePixelRatio}x
          </span>
        </Row>
        <Row label="User agent">
          <span className="selectable max-w-80 truncate text-[0.74rem] text-faint" title={navigator.userAgent}>
            {navigator.userAgent}
          </span>
        </Row>
      </Group>

      <Group
        title="Keyboard shortcuts"
        description="Some combinations are reserved by the browser or your operating system and may not reach FoxOS."
      >
        {SHORTCUTS.map((s) => (
          <Row key={s.keys} label={s.description}>
            <kbd className="rounded-md bg-hover px-2 py-0.5 font-mono text-[0.74rem] text-muted ring-1 ring-line">
              {s.keys}
            </kbd>
          </Row>
        ))}
        <Row label="Open the launcher">
          <kbd className="rounded-md bg-hover px-2 py-0.5 font-mono text-[0.74rem] text-muted ring-1 ring-line">
            Tap Meta / Windows key
          </kbd>
        </Row>
      </Group>
    </>
  )
}
