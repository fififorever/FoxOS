import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, Plug, Plus, ShieldAlert, Trash2, XCircle } from 'lucide-react'
import {
  INTEGRATION_DEFS,
  INTEGRATION_KINDS,
  type IntegrationInput,
  type IntegrationKind,
  type IntegrationsStatus,
  type IntegrationSummary,
  type IntegrationTestResult,
} from '@shared/widgets'
import { uid } from '@/lib/id'
import { dialogs } from '@/os/ui/dialogs'
import { getWidgetsStatus, serverAvailable, testIntegration, useIntegrations } from '@/os/widgets/api'
import { Button, EmptyState, Select, Switch, TextInput } from '@/shell/ui/controls'
import { Field, ListItem, ListPane } from '@/shell/ui/personal'

const blank = (kind: IntegrationKind = 'proxmox'): IntegrationInput => ({
  kind,
  name: INTEGRATION_DEFS[kind].name,
  url: '',
  insecureTls: false,
  secrets: {},
})

function TestResult({ result }: { result: IntegrationTestResult | 'testing' | null }) {
  if (!result) return null
  if (result === 'testing') {
    return (
      <div className="flex items-center gap-2 text-[0.82rem] text-muted">
        <Loader2 size={15} className="animate-spin" /> Testing the connection...
      </div>
    )
  }
  return (
    <div
      className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[0.82rem] ${result.ok ? 'bg-emerald-400/10 text-emerald-300' : 'bg-red-400/10 text-red-300'}`}
    >
      {result.ok ? (
        <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
      ) : (
        <XCircle size={16} className="mt-0.5 shrink-0" />
      )}
      <span>{result.message}</span>
    </div>
  )
}

function Editor({
  id,
  existing,
  owner,
  onSaved,
  onDeleted,
}: {
  id: string
  existing: IntegrationSummary | null
  owner: boolean
  onSaved: (id: string) => void
  onDeleted: () => void
}) {
  const [draft, setDraft] = useState<IntegrationInput>(() =>
    existing
      ? { kind: existing.kind, name: existing.name, url: existing.url, insecureTls: existing.insecureTls, secrets: {} }
      : blank(),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<IntegrationTestResult | 'testing' | null>(null)
  const def = INTEGRATION_DEFS[draft.kind]
  const patch = (change: Partial<IntegrationInput>) => setDraft((d) => ({ ...d, ...change }))

  const runTest = async () => {
    setResult('testing')
    try {
      setResult(await testIntegration(id))
    } catch (e) {
      setResult({ ok: false, message: (e as Error).message })
    }
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await useIntegrations.getState().save(id, draft)
      // Secrets are write-only: clear them from the form once the server has them.
      setDraft((d) => ({ ...d, secrets: {} }))
      onSaved(id)
      await runTest()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!existing) return
    const ok = await dialogs.confirm(`Remove ${existing.name}?`, {
      message: 'Widgets using it will ask you to pick another integration.',
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    await useIntegrations.getState().remove(existing.id)
    onDeleted()
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h2 className="text-[1rem] font-semibold">{existing ? existing.name : 'New integration'}</h2>
        <p className="text-[0.78rem] text-faint">{def.description}</p>
      </div>
      {!existing && INTEGRATION_KINDS.length > 1 && (
        <Field label="Service">
          <Select
            value={draft.kind}
            onChange={(e) => setDraft(blank(e.target.value as IntegrationKind))}
            className="w-full"
          >
            {INTEGRATION_KINDS.map((k) => (
              <option key={k} value={k}>
                {INTEGRATION_DEFS[k].name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Name">
        <TextInput value={draft.name} onChange={(e) => patch({ name: e.target.value })} maxLength={100} />
      </Field>
      <Field
        label="URL"
        hint={
          owner
            ? 'Any http(s) address, including your LAN.'
            : 'Your account can only reach public https addresses. Superusers can reach the LAN.'
        }
      >
        <TextInput
          value={draft.url}
          onChange={(e) => patch({ url: e.target.value })}
          placeholder={def.urlPlaceholder}
          spellCheck={false}
        />
      </Field>
      {def.secrets.map((secret) => {
        const saved = existing?.secretKeys.includes(secret.key) && existing.kind === draft.kind
        return (
          <Field
            key={secret.key}
            label={secret.label}
            hint={saved ? 'Saved. Leave blank to keep it, or type a new value to replace it.' : secret.hint}
          >
            <TextInput
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={draft.secrets[secret.key] ?? ''}
              placeholder={saved ? '••••••••  (saved)' : secret.placeholder}
              onChange={(e) => patch({ secrets: { ...draft.secrets, [secret.key]: e.target.value } })}
            />
          </Field>
        )
      })}
      <label className="flex items-center justify-between gap-4">
        <span>
          <span className="block text-[0.86rem]">Allow self-signed certificate</span>
          <span className="block text-[0.74rem] text-faint">
            Skips TLS verification for this service only. Proxmox uses a self-signed certificate by default.
          </span>
        </span>
        <Switch
          label="Allow self-signed certificate"
          checked={draft.insecureTls}
          onChange={(insecureTls) => patch({ insecureTls })}
        />
      </label>
      {error && <div className="text-[0.82rem] text-red-400">{error}</div>}
      <div className="flex items-center gap-2">
        <Button variant="primary" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving...' : existing ? 'Save and test' : 'Add and test'}
        </Button>
        {existing && (
          <Button disabled={result === 'testing'} onClick={() => void runTest()}>
            Test connection
          </Button>
        )}
        {existing && (
          <Button variant="ghost" className="ml-auto text-red-400" onClick={() => void remove()}>
            <Trash2 size={14} /> Remove
          </Button>
        )}
      </div>
      <TestResult result={result} />
    </div>
  )
}

export function IntegrationsSection() {
  const { items, loaded, error, load } = useIntegrations()
  const [status, setStatus] = useState<IntegrationsStatus | null>(null)
  const [selected, setSelected] = useState<string | 'new' | null>(null)
  // Kept across the first save, so the editor (and its test result) isn't remounted when the new integration appears in the list.
  const [newId, setNewId] = useState(uid)
  const startNew = () => {
    setNewId(uid())
    setSelected('new')
  }

  useEffect(() => {
    void load()
    void getWidgetsStatus().then(setStatus)
  }, [load])

  if (!serverAvailable()) {
    return (
      <div className="flex-1">
        <EmptyState
          icon={<Plug size={30} />}
          title="Integrations need the FoxOS server"
          hint="FoxOS is running in local browser mode, so there is nowhere safe to keep API tokens."
        />
      </div>
    )
  }
  if (status && !status.available) {
    return (
      <div className="flex-1">
        <EmptyState
          icon={<ShieldAlert size={30} />}
          title="Integrations are not set up on this server"
          hint={status.error}
        />
      </div>
    )
  }

  const current =
    selected === 'new' ? null : (items.find((i) => i.id === selected) ?? (selected ? null : items[0]) ?? null)
  const showEditor = selected === 'new' || current !== null

  return (
    <>
      <ListPane
        width="w-60"
        header={
          <Button className="w-full" onClick={startNew}>
            <Plus size={14} /> Add integration
          </Button>
        }
        footer="Secrets are encrypted on the server and never sent back to the browser."
      >
        {!loaded && <div className="p-2 text-[0.8rem] text-faint">Loading...</div>}
        {error && <div className="p-2 text-[0.8rem] text-red-400">{error}</div>}
        {items.map((i) => (
          <ListItem
            key={i.id}
            selected={current?.id === i.id && selected !== 'new'}
            onClick={() => setSelected(i.id)}
            title={i.name}
            meta={`${INTEGRATION_DEFS[i.kind].name} · ${i.url}`}
          />
        ))}
      </ListPane>
      <div className="min-w-0 flex-1 overflow-y-auto p-5">
        {showEditor ? (
          <Editor
            key={selected === 'new' ? newId : current!.id}
            id={selected === 'new' ? newId : current!.id}
            existing={current}
            owner={status?.owner ?? false}
            onSaved={setSelected}
            onDeleted={() => setSelected(null)}
          />
        ) : (
          <EmptyState
            icon={<Plug size={30} />}
            title="No integrations yet"
            hint="Connect a service like Proxmox to use the Homelab widgets."
            action={{ label: 'Add integration', onClick: startNew }}
          />
        )}
      </div>
    </>
  )
}
