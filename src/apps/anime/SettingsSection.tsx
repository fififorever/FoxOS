import { useEffect } from 'react'
import { ExternalLink, Link2, Link2Off, RefreshCw } from 'lucide-react'
import type { AnimeSettings, TitleLanguage } from '@shared/anime'
import { launchApp } from '@/os/launch'
import { updateAnimeSettings, useAniList, useAnimeSettings } from '@/os/anime/store'
import { serverAvailable } from '@/os/widgets/api'
import { Group, Row } from '@/apps/settings/layout'
import { Button, Segmented, Switch } from '@/shell/ui/controls'
import { updateAppNotification, useCareSettings } from '@/os/care/services'
import { appNotificationPreference } from '@shared/notificationPreferences'

export function SettingsSection() {
  const settings = useAnimeSettings()
  const notifications = useCareSettings((s) => s.settings)
  const { status, connect, disconnect, syncNow, load } = useAniList()
  const local = !serverAvailable()

  // The sign-in popup may finish while this window is unfocused.
  useEffect(() => {
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load])

  const setSync = (patch: Partial<AnimeSettings>) => {
    updateAnimeSettings(patch)
    if (status?.connected) void syncNow()
  }

  return (
    <div className="mx-auto max-w-2xl p-5">
      <Group
        title="AniList account"
        description="Browse your lists and update progress from FoxOS. The sign-in stays on the FoxOS server."
      >
        {local ? (
          <Row
            label="Not available"
            hint="FoxOS is running in local browser mode. Browsing and tracking still work."
            children={null}
          />
        ) : !status?.configured ? (
          <Row
            label="Not set up on this server"
            hint="Set ANILIST_CLIENT_ID, ANILIST_CLIENT_SECRET and ANILIST_REDIRECT_URI in the server's .env (see .env.example)."
            children={null}
          />
        ) : !status.canStoreToken ? (
          <Row label="Cannot store the sign-in" hint="Set WIDGET_SECRET_KEY in the server's .env." children={null} />
        ) : status.connected && status.viewer ? (
          <>
            <Row
              label={`Connected as ${status.viewer.name}`}
              hint={
                status.expiresAt ? `Sign-in valid until ${new Date(status.expiresAt).toLocaleDateString()}` : undefined
              }
            >
              {status.viewer.avatar && <img src={status.viewer.avatar} alt="" className="h-8 w-8 rounded-lg" />}
              <Button variant="ghost" onClick={() => void disconnect()}>
                <Link2Off size={14} /> Disconnect
              </Button>
            </Row>
            <Row
              label="List sync"
              hint={
                status.lastSyncError
                  ? `Last sync failed: ${status.lastSyncError}`
                  : status.lastSyncAt
                    ? `Last synced ${new Date(status.lastSyncAt).toLocaleString()}. Runs hourly.`
                    : 'Runs hourly.'
              }
            >
              <Button onClick={() => void syncNow()}>
                <RefreshCw size={14} /> Sync now
              </Button>
            </Row>
          </>
        ) : (
          <Row
            label={status.viewer ? 'Sign-in expired' : 'Not connected'}
            hint="Opens AniList in a popup to approve FoxOS."
          >
            <Button variant="primary" onClick={connect}>
              <Link2 size={14} /> Connect AniList
            </Button>
          </Row>
        )}
      </Group>

      <Group
        title="Tracking"
        description="Which shows get release tracking besides the ones you add yourself. Turning a list off removes the shows it added; shows you added stay."
      >
        <Row label="Track my Watching list" hint="Including Rewatching">
          <Switch
            label="Track my Watching list"
            checked={settings.syncWatching}
            onChange={(syncWatching) => setSync({ syncWatching })}
          />
        </Row>
        <Row label="Track my Planning list">
          <Switch
            label="Track my Planning list"
            checked={settings.syncPlanning}
            onChange={(syncPlanning) => setSync({ syncPlanning })}
          />
        </Row>
        <Row label="Alerts for synced shows" hint="Whether shows added by sync start with alerts on">
          <Switch
            label="Alerts for synced shows"
            checked={settings.syncAlerts}
            onChange={(syncAlerts) => updateAnimeSettings({ syncAlerts })}
          />
        </Row>
      </Group>

      <Group
        title="New-episode alerts"
        description={
          status?.worker === false
            ? 'The episode worker is turned off on this server (ANIME_WORKER=false).'
            : 'The FoxOS server checks every few minutes, even when FoxOS is closed.'
        }
      >
        <Row label="FoxOS notification">
          <Switch
            label="FoxOS notification"
            checked={settings.alertFoxOS}
            onChange={(alertFoxOS) => updateAnimeSettings({ alertFoxOS })}
          />
        </Row>
        <Row label="Discord" hint="Uses the Discord webhook from your reminder settings">
          <Button variant="ghost" onClick={() => launchApp('settings', { section: 'reminders' })}>
            Reminder settings <ExternalLink size={12} />
          </Button>
          <Switch
            label="Discord"
            checked={appNotificationPreference(notifications, 'anime', 'discord', settings.alertDiscord)}
            onChange={(on) => updateAppNotification('anime', 'discord', on)}
          />
        </Row>
      </Group>

      <Group title="Display">
        <Row label="Titles">
          <Segmented<TitleLanguage>
            value={settings.titleLanguage}
            options={[
              { value: 'english', label: 'English' },
              { value: 'romaji', label: 'Romaji' },
              { value: 'native', label: 'Native' },
            ]}
            onChange={(titleLanguage) => updateAnimeSettings({ titleLanguage })}
          />
        </Row>
        <Row label="Show adult titles in Browse">
          <Switch
            label="Show adult titles"
            checked={settings.showAdult}
            onChange={(showAdult) => updateAnimeSettings({ showAdult })}
          />
        </Row>
      </Group>
    </div>
  )
}
