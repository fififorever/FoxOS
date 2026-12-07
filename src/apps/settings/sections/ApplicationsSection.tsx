import { RotateCcw } from 'lucide-react'
import { appsThatOpen, listApps } from '@/os/apps/registry'
import { APP_CATALOG, canonicalAppId, type AppId } from '@shared/apps'
import type { FileCategory } from '@/os/fs/types'
import { useAccount } from '@/os/auth'
import { launchApp } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { dialogs } from '@/os/ui/dialogs'
import { useWindows } from '@/os/windows/store'
import { AppIcon } from '@/shell/ui/AppIcon'
import { Button, Select, Switch } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

const CATEGORY_LABELS: Record<FileCategory, string> = {
  text: 'Text files',
  image: 'Images',
  audio: 'Audio',
  other: 'Other files',
}

export function ApplicationsSection() {
  const isSuperuser = useAccount((s) => s.user?.role === 'superuser')
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  const apps = listApps().sort((a, b) => a.name.localeCompare(b.name))

  const resetApp = async (appId: string) => {
    const app = apps.find((a) => a.id === appId)!
    const ok = await dialogs.confirm(`Reset ${app.name}?`, {
      message: 'All data stored by this app will be deleted.',
      confirmLabel: 'Reset',
      danger: true,
    })
    if (!ok) return
    const wm = useWindows.getState()
    for (const w of wm.windows.filter((w) => w.appId === appId)) wm.close(w.id)
    await app.resetData!()
    notify({ title: `${app.name} reset`, icon: app.id, tone: 'success' })
  }

  const togglePin = (appId: string, on: boolean) =>
    update({ pinnedApps: on ? [...settings.pinnedApps, appId] : settings.pinnedApps.filter((id) => id !== appId) })

  return (
    <>
      {isSuperuser && (
        <Group title="App and section access">
          <Row label="Access controls">
            <Button onClick={() => launchApp('admin', { section: 'apps' })}>Manage access</Button>
          </Row>
        </Group>
      )}
      <Group title="Default applications" description="Which app opens a file when you double-click it.">
        {(Object.keys(CATEGORY_LABELS) as FileCategory[]).map((category) => {
          const candidates = appsThatOpen(category)
          if (candidates.length === 0) return null
          return (
            <Row key={category} label={CATEGORY_LABELS[category]}>
              <Select
                aria-label={`Default app for ${CATEGORY_LABELS[category].toLowerCase()}`}
                value={settings.defaultApps[category] ?? ''}
                onChange={(e) => update({ defaultApps: { ...settings.defaultApps, [category]: e.target.value } })}
              >
                {candidates.map((app) => (
                  <option key={app.id} value={app.id}>
                    {canonicalAppId(app.id) !== app.id
                      ? `${app.name} (${APP_CATALOG[canonicalAppId(app.id) as AppId].name})`
                      : app.name}
                  </option>
                ))}
              </Select>
            </Row>
          )
        })}
      </Group>

      <Group title="Installed applications">
        {apps.map((app) => (
          <div key={app.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <AppIcon appId={app.id} size={32} />
            <div className="min-w-32 flex-1">
              <div className="text-[0.86rem]">{app.name}</div>
              <div className="text-[0.8rem] leading-relaxed text-muted">
                {app.category} · {app.description}
              </div>
            </div>
            <label className="flex items-center gap-2 text-[0.76rem] text-muted">
              Pinned
              <Switch
                label={`Pin ${app.name}`}
                checked={settings.pinnedApps.includes(app.id)}
                onChange={(on) => togglePin(app.id, on)}
              />
            </label>
            <Button
              disabled={!app.resetData}
              onClick={() => void resetApp(app.id)}
              title={app.resetData ? 'Delete this app’s data' : 'This app stores no data of its own'}
            >
              <RotateCcw size={13} /> Reset
            </Button>
          </div>
        ))}
      </Group>
    </>
  )
}
