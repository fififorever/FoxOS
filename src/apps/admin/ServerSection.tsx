import { useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, RefreshCw } from 'lucide-react'
import type { ServerHealth, ServerSettings } from '@shared/admin'
import { formatBytes, formatDuration } from '@/lib/format'
import { admin } from '@/os/admin'
import { notify } from '@/os/notifications/store'
import { Group, Row } from '@/apps/settings/layout'
import { Button, IconButton, Segmented, TextInput } from '@/shell/ui/controls'

type SignupChoice = 'open' | 'closed' | 'env'

export function ServerSection() {
  const [health, setHealth] = useState<ServerHealth | null>(null)
  const [settings, setSettings] = useState<ServerSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [webhookUrl, setWebhookUrl] = useState('')
  const [webhookBusy, setWebhookBusy] = useState(false)
  const load = () => {
    setError(null)
    Promise.all([admin.health(), admin.settings()]).then(
      ([h, s]) => (setHealth(h), setSettings(s)),
      (e: Error) => setError(e.message),
    )
  }
  useEffect(load, [])

  const choice: SignupChoice =
    settings?.allowSignup === true ? 'open' : settings?.allowSignup === false ? 'closed' : 'env'
  const setChoice = async (next: SignupChoice) => {
    try {
      const updated = await admin.saveSettings({ allowSignup: next === 'env' ? null : next === 'open' })
      setSettings((current) => current && { ...current, ...updated })
      setHealth(await admin.health())
    } catch (e) {
      notify({ title: 'Not saved', message: (e as Error).message, tone: 'error', icon: 'admin' })
    }
  }

  const runWebhookAction = async (action: () => Promise<void>, title: string) => {
    setWebhookBusy(true)
    try {
      await action()
      notify({ title, tone: 'success', icon: 'admin' })
    } catch (e) {
      notify({ title: 'Server notifications', message: (e as Error).message, tone: 'error', icon: 'admin' })
    } finally {
      setWebhookBusy(false)
    }
  }
  const saveWebhook = (url: string | null) =>
    runWebhookAction(
      async () => {
        const updated = await admin.saveServerNotificationWebhook(url)
        setSettings((current) => current && { ...current, ...updated })
        setWebhookUrl('')
      },
      url === null ? 'Webhook removed' : 'Webhook saved',
    )

  if (error) return <p className="p-6 text-[0.86rem] text-red-400">{error}</p>
  if (!health || !settings) return <p className="p-6 text-[0.86rem] text-faint">Loading...</p>
  return (
    <div className="mx-auto max-w-3xl p-6 @max-2xl/app:p-4">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h2 className="text-[1.3rem] font-semibold">Server</h2>
          <p className="text-[0.82rem] text-faint">
            FoxOS {health.version} · up {formatDuration(health.uptimeSec * 1000)} · {health.storage.users} account
            {health.storage.users === 1 ? '' : 's'} using {formatBytes(health.storage.totalBytes)}
          </p>
        </div>
        <IconButton aria-label="Refresh" title="Refresh" onClick={load} disabled={webhookBusy}>
          <RefreshCw size={15} />
        </IconButton>
      </div>

      <Group
        title="Sign-ups"
        description="Whether people can create their own account on the sign-in screen. Superusers can always create accounts here."
      >
        <Row
          label="New accounts"
          hint={
            health.signup.source === 'env'
              ? `Following ALLOW_SIGNUP in .env: currently ${health.signup.allowed ? 'open' : 'closed'}.`
              : `Set here: ${health.signup.allowed ? 'anyone can sign up' : 'invite only'}.`
          }
        >
          <Segmented<SignupChoice>
            value={choice}
            onChange={(v) => void setChoice(v)}
            options={[
              { value: 'closed', label: 'Invite only' },
              { value: 'open', label: 'Open' },
              { value: 'env', label: 'Use .env' },
            ]}
          />
        </Row>
      </Group>

      <Group
        title="Server notifications"
        description="Send account creation notifications to a Discord channel or HTTPS webhook."
      >
        <form
          className="space-y-3 px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (webhookUrl.trim() && !webhookBusy) void saveWebhook(webhookUrl.trim())
          }}
        >
          <label className="block space-y-1.5">
            <span className="block text-[0.86rem]">Webhook URL</span>
            <TextInput
              type="password"
              autoComplete="off"
              inputMode="url"
              maxLength={2048}
              disabled={webhookBusy}
              value={webhookUrl}
              onChange={(event) => setWebhookUrl(event.target.value)}
              placeholder={
                settings.serverNotificationsConfigured ? 'Paste a URL to replace the saved webhook' : 'https://…'
              }
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={webhookBusy || !webhookUrl.trim()}>
              Save webhook
            </Button>
            {settings.serverNotificationsConfigured && (
              <>
                <Button
                  disabled={webhookBusy}
                  onClick={() => void runWebhookAction(admin.testServerNotification, 'Test notification sent')}
                >
                  Send test
                </Button>
                <Button variant="ghost" disabled={webhookBusy} onClick={() => void saveWebhook(null)}>
                  Remove webhook
                </Button>
              </>
            )}
            <span className="text-[0.8rem] text-faint">
              {settings.serverNotificationsConfigured ? 'Webhook configured' : 'Webhook disabled'}
            </span>
          </div>
        </form>
      </Group>

      <Group title="Features" description="What this server has configured. Missing ones just turn the feature off.">
        {health.features.map((f) => (
          <Row key={f.name} label={f.name} hint={f.detail}>
            {f.ok ? (
              <CheckCircle2 size={18} className="text-emerald-400" />
            ) : (
              <CircleAlert size={18} className="text-amber-400" />
            )}
          </Row>
        ))}
      </Group>

      <Group title="Background workers">
        {health.workers.map((w) => (
          <Row key={w.name} label={w.name} hint={w.running ? `Running ${w.detail}` : 'Turned off in .env'}>
            <span className={w.running ? 'text-[0.82rem] text-emerald-400' : 'text-[0.82rem] text-faint'}>
              {w.running ? 'running' : 'off'}
            </span>
          </Row>
        ))}
      </Group>

      <Group title="Versions">
        <Row label="FoxOS">{health.version}</Row>
        <Row label="Node.js">{health.node}</Row>
        <Row label="Database">{health.database}</Row>
        <Row label="Started">{new Date(health.startedAt).toLocaleString()}</Row>
      </Group>
    </div>
  )
}
