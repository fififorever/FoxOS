import { useEffect, useId, useMemo, useState, type ComponentProps } from 'react'
import { CheckCircle2, Loader2, Send, XCircle } from 'lucide-react'
import type { CareServerStatus, CareTestResult } from '@shared/care/api'
import { isValidTimezone } from '@shared/care/timezone'
import { apiRequest } from '@/os/api'
import { useAccount } from '@/os/auth'
import { browserTimezone, updateAppNotification, useCareSettings } from '@/os/care/services'
import { APP_CATALOG, APP_IDS, accountCanUseApp } from '@shared/apps'
import { appNotificationPreference } from '@shared/notificationPreferences'
import { useAnimeSettings } from '@/os/anime/store'
import { notificationLogStore } from '@/os/care/stores'
import { useRecords } from '@/os/personal/recordStore'
import { notify } from '@/os/notifications/store'
import { storage } from '@/os/storage'
import { cn, formatDate } from '@/lib/format'
import { Button, Select, Switch, TextInput } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

const TYPE_LABELS: Record<string, string> = {
  MEDICATION_REMINDER: 'Medication',
  MISSED_DOSE_FOLLOWUP: 'Follow-up',
  MISSED_DOSE_LOGGED: 'Missed dose',
  APPOINTMENT_REMINDER: 'Appointment',
  REFILL_DUE: 'Refill',
  WEEKLY_SUMMARY: 'Weekly summary',
  CHECK_IN_REMINDER: 'Check-in',
  GOAL_REMINDER: 'Goals',
  ROUTINE_REMINDER: 'Routine',
  REMINDER: 'Reminder',
  TEST: 'Test',
}
const CHANNEL_LABELS: Record<string, string> = { FOXOS: 'FoxOS', DISCORD: 'Discord', DISCORD_DM: 'Discord DM' }

/** Text field that saves on blur or Enter, so typing doesn't write on every keystroke. */
function DeferredInput({
  value,
  onCommit,
  ...props
}: { value: string; onCommit: (value: string) => void } & Omit<
  ComponentProps<typeof TextInput>,
  'value' | 'onChange'
>) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <TextInput
      {...props}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onCommit(draft.trim())}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

function ChannelRadio({
  label,
  channel,
  value,
  onChange,
}: {
  label: string
  channel: string
  value: boolean
  onChange: (value: boolean) => void
}) {
  const name = useId()
  return (
    <fieldset className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2">
      <legend className="sr-only">{label}</legend>
      <span className="text-xs font-medium" aria-hidden="true">
        {channel}
      </span>
      {[true, false].map((on) => (
        <label
          key={String(on)}
          className={cn(
            'flex cursor-pointer items-center gap-1.5 rounded px-1 text-xs',
            value === on ? 'text-fg' : 'text-faint',
          )}
        >
          <input
            type="radio"
            name={name}
            value={String(on)}
            checked={value === on}
            onChange={() => onChange(on)}
            className="accent-accent focus-visible:outline-2 focus-visible:outline-accent"
          />
          {on ? 'On' : 'Off'}
        </label>
      ))}
    </fieldset>
  )
}

export function RemindersSection() {
  const account = useAccount((s) => s.user)
  const settings = useCareSettings((s) => s.settings)
  const update = useCareSettings((s) => s.update)
  const logs = useRecords(notificationLogStore)
  const [server, setServer] = useState<CareServerStatus | null>(null)
  const [testing, setTesting] = useState(false)
  const [results, setResults] = useState<CareTestResult[] | null>(null)
  const serverMode = storage().backend === 'mariadb'
  const [appSearch, setAppSearch] = useState('')
  const anime = useAnimeSettings()
  const apps = APP_IDS.filter(
    (id) =>
      accountCanUseApp(account, id) &&
      `${APP_CATALOG[id].name} ${APP_CATALOG[id].category}`.toLowerCase().includes(appSearch.trim().toLowerCase()),
  ).sort((a, b) => APP_CATALOG[a].name.localeCompare(APP_CATALOG[b].name))

  useEffect(() => {
    void notificationLogStore.refresh()
    if (serverMode)
      void apiRequest<CareServerStatus>('/care/status')
        .then(setServer)
        .catch(() => setServer(null))
  }, [serverMode])

  const timezones = useMemo(() => {
    const zones = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
    return [...new Set(['UTC', browserTimezone(), settings.timezone, ...zones])].filter(isValidTimezone)
  }, [settings.timezone])

  const sendTest = async () => {
    setTesting(true)
    setResults(null)
    try {
      const response = await apiRequest<{ results: CareTestResult[] }>('/care/test', { method: 'POST' })
      setResults(response.results)
      void notificationLogStore.refresh()
    } catch (error) {
      notify({
        title: 'Test not sent',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error',
        icon: 'settings',
      })
    } finally {
      setTesting(false)
    }
  }

  const recent = [...logs].sort((a, b) => b.createdAt - a.createdAt).slice(0, 40)

  return (
    <>
      <Group
        title="General"
        description="Routine, medication, appointment, goal and check-in times are interpreted in this timezone."
      >
        <Row
          label="Timezone"
          hint={settings.timezone !== browserTimezone() ? `This computer is set to ${browserTimezone()}` : undefined}
        >
          <Select value={settings.timezone} onChange={(e) => update({ timezone: e.target.value })} className="w-56">
            {timezones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </Select>
        </Row>
        <Row
          label="Batch reminders (minutes)"
          hint="0 sends each reminder separately. Otherwise doses due within this window arrive as one message."
        >
          <TextInput
            type="number"
            min={0}
            max={120}
            value={settings.batchWindowMinutes}
            onChange={(e) =>
              update({ batchWindowMinutes: Math.min(120, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })
            }
            className="w-24"
          />
        </Row>
      </Group>

      <Group
        title="Delivery connections"
        description={
          serverMode
            ? 'Master controls for each channel. Set up your connections here, then choose which apps can use them below.'
            : 'Discord requires server storage. App preferences are saved here, but this browser can only deliver FoxOS notifications while open.'
        }
      >
        <Row label="FoxOS desktop notifications">
          <Switch
            label="FoxOS desktop notifications"
            checked={settings.notifyFoxOS}
            onChange={(notifyFoxOS) => update({ notifyFoxOS })}
          />
        </Row>
        <Row label="Discord notifications" hint={serverMode ? undefined : 'Requires the FoxOS server'}>
          <Switch
            label="Discord notifications"
            checked={settings.notifyDiscord}
            onChange={(notifyDiscord) => update({ notifyDiscord })}
          />
        </Row>
        {settings.notifyDiscord && (
          <>
            <Row label="Discord webhook URL" hint="Channel webhook that receives your reminders">
              <DeferredInput
                type="url"
                value={settings.discordWebhookUrl}
                onCommit={(discordWebhookUrl) => update({ discordWebhookUrl })}
                placeholder="https://discord.com/api/webhooks/..."
                className="w-80"
              />
            </Row>
            <Row
              label="Discord user ID (optional)"
              hint={
                server && !server.discordDm
                  ? 'Gets @mentioned in reminders. Missed-dose DMs need DISCORD_BOT_TOKEN on the server.'
                  : 'Gets @mentioned in reminders and receives missed-dose follow-ups by DM'
              }
            >
              <DeferredInput
                value={settings.discordUserId}
                onCommit={(discordUserId) => update({ discordUserId: discordUserId.replace(/\D/g, '') })}
                placeholder="683530527239962627"
                className="w-56"
              />
            </Row>
          </>
        )}
        {serverMode && (
          <div className="px-4 py-3">
            <Button
              disabled={testing || !settings.notifyDiscord || !settings.discordWebhookUrl}
              onClick={() => void sendTest()}
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send test notification
            </Button>
            {results && (
              <div className="mt-2 space-y-1">
                {results.map((r) => (
                  <div
                    key={r.channel}
                    className={cn(
                      'flex items-center gap-1.5 text-[0.8rem]',
                      r.ok ? 'text-emerald-400' : 'text-red-400',
                    )}
                  >
                    {r.ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />} {CHANNEL_LABELS[r.channel] ?? r.channel}
                    : {r.ok ? 'delivered' : r.error}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Group>

      <Group
        title="App notification preferences"
        description="Choose which apps can use your Discord connection. App schedules and reminder switches still control when notifications are created."
      >
        <div className="space-y-2 px-4 py-3">
          <TextInput
            aria-label="Search app notification preferences"
            placeholder="Find an app…"
            value={appSearch}
            onChange={(e) => setAppSearch(e.target.value)}
          />
          <p className="text-xs text-muted">Discord connection: {settings.notifyDiscord ? 'On' : 'Off'}</p>
          <p className="text-xs text-faint">
            Apps without automatic alerts keep these preferences ready for future notifications.
          </p>
        </div>
        {apps.map((id) => (
          <div key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-sm font-medium">{APP_CATALOG[id].name}</p>
              <p className="text-xs text-faint">{APP_CATALOG[id].category}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ChannelRadio
                label={`${APP_CATALOG[id].name} Discord notifications`}
                channel="Discord"
                value={appNotificationPreference(
                  settings,
                  id,
                  'discord',
                  id === 'anime' ? anime.alertDiscord : undefined,
                )}
                onChange={(on) => updateAppNotification(id, 'discord', on)}
              />
            </div>
          </div>
        ))}
        {!apps.length && <p className="px-4 py-4 text-sm text-faint">No apps match “{appSearch}”.</p>}
      </Group>

      <Group title="Summaries and check-ins">
        <Row label="Weekly summary" hint="A Sunday-evening recap of your week: doses taken, best day and your streak">
          <Switch
            label="Weekly summary"
            checked={settings.weeklySummary}
            onChange={(weeklySummary) => update({ weeklySummary })}
          />
        </Row>
        <Row label="Daily check-in reminder" hint="A daily “how are you feeling?” nudge to check in with Wellbeing">
          <Switch
            label="Daily check-in reminder"
            checked={settings.notifyCheckIn}
            onChange={(notifyCheckIn) => update({ notifyCheckIn })}
          />
        </Row>
        {settings.notifyCheckIn && (
          <Row label="Reminder time">
            <TextInput
              type="time"
              value={settings.checkInReminderTime}
              onChange={(e) => e.target.value && update({ checkInReminderTime: e.target.value })}
              className="w-32"
            />
          </Row>
        )}
      </Group>

      <Group title="Delivery history" description="Every reminder and whether it reached each channel.">
        {recent.length === 0 ? (
          <div className="px-4 py-4 text-[0.82rem] text-faint">Nothing has been sent yet.</div>
        ) : (
          <table className="w-full text-[0.8rem]">
            <tbody>
              {recent.map((log) => (
                <tr key={log.id} className="border-t border-line first:border-t-0">
                  <td className="py-1.5 pl-4 text-faint tabular-nums">{formatDate(log.createdAt)}</td>
                  <td className="py-1.5">{TYPE_LABELS[log.type] ?? log.type}</td>
                  <td className="py-1.5 text-muted">{CHANNEL_LABELS[log.channel] ?? log.channel}</td>
                  <td className="max-w-72 truncate py-1.5 text-muted" title={log.error ?? log.subject}>
                    {log.subject}
                  </td>
                  <td
                    className={cn(
                      'py-1.5 pr-4 text-right',
                      log.status === 'SUCCESS' ? 'text-emerald-400' : 'text-red-400',
                    )}
                    title={log.error ?? undefined}
                  >
                    {log.status === 'SUCCESS'
                      ? 'Sent'
                      : `Failed${log.attempts > 1 ? ` after ${log.attempts} tries` : ''}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Group>
    </>
  )
}
