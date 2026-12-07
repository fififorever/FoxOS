import { useEffect, useState } from 'react'
import type { AdminUser, AppAccessPolicy } from '@shared/admin'
import {
  APP_CATALOG,
  APP_GROUPS,
  APP_IDS,
  MANAGED_APPS,
  accountCanUseApp,
  appDestination,
  canDisableSectionForEveryone,
  canManageApp,
  effectiveDisabledApps,
  type AppId,
  type AppOverrides,
} from '@shared/apps'
import { admin } from '@/os/admin'
import { useAccount } from '@/os/auth'
import { Button, Select, TextInput } from '@/shell/ui/controls'

const EMPTY_POLICY: AppAccessPolicy = { disabledByDefault: [], disabledForEveryone: [] }
const TOP_LEVEL_APPS = APP_IDS.filter((id) => !appDestination(id))

/** Defaults and per-account exceptions share the same editor and app catalog. */
export function AppAccessSection({ user, onChanged }: { user?: AdminUser; onChanged?: (user: AdminUser) => void }) {
  const [policy, setPolicy] = useState<AppAccessPolicy | null>(null)
  const [overrides, setOverrides] = useState<AppOverrides>(user?.appOverrides ?? {})
  const [draft, setDraft] = useState<AppAccessPolicy>(EMPTY_POLICY)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (user?.role === 'superuser') return
    let active = true
    admin.appPolicy().then(
      (loaded) => {
        if (!active) return
        setPolicy(loaded)
        setDraft(loaded)
      },
      (e: Error) => {
        if (active) setError(e.message)
      },
    )
    return () => {
      active = false
    }
  }, [user?.role])

  const dirty =
    policy !== null &&
    MANAGED_APPS.some((id) =>
      user
        ? overrides[id] !== user.appOverrides[id]
        : draft.disabledByDefault.includes(id) !== policy.disabledByDefault.includes(id) ||
          draft.disabledForEveryone.includes(id) !== policy.disabledForEveryone.includes(id),
    )

  const change = (id: AppId, value: string) => {
    setSaved(false)
    if (user) {
      setOverrides((previous) => {
        const next = { ...previous }
        if (value === 'default') delete next[id]
        else next[id] = value === 'enabled'
        return next
      })
    } else {
      setDraft((previous) => ({
        disabledByDefault: [
          ...previous.disabledByDefault.filter((app) => app !== id),
          ...(value === 'disabled' ? [id] : []),
        ],
        disabledForEveryone: [
          ...previous.disabledForEveryone.filter((app) => app !== id),
          ...(value === 'everyone' ? [id] : []),
        ],
      }))
    }
  }

  const changeAll = (enabled: boolean) => {
    setSaved(false)
    if (user) setOverrides(Object.fromEntries(MANAGED_APPS.map((id) => [id, enabled])))
    else
      setDraft((previous) => ({
        ...previous,
        disabledByDefault: enabled ? [] : MANAGED_APPS.filter((id) => !previous.disabledForEveryone.includes(id)),
      }))
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      if (user) {
        const updated = await admin.setApps(user.id, overrides)
        setOverrides(updated.appOverrides)
        onChanged?.(updated)
      } else {
        const updated = await admin.saveAppPolicy(draft)
        setPolicy(updated)
        setDraft(updated)
        // The signed-in superuser's effective restrictions are the server-wide ones.
        const account = useAccount.getState().user
        if (account?.role === 'superuser')
          useAccount.setState({ user: { ...account, disabledApps: updated.disabledForEveryone } })
      }
      setSaved(true)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (user?.role === 'superuser')
    return (
      <p className="text-[0.84rem] text-muted">
        Account overrides apply to regular users. Use Administration’s App access page to disable a section for every
        account.
      </p>
    )

  const search = query.trim().toLowerCase()
  const matches = (id: AppId) => `${APP_CATALOG[id].name} ${APP_CATALOG[id].category}`.toLowerCase().includes(search)
  const groups = TOP_LEVEL_APPS.flatMap((appId) => {
    const sections = (APP_GROUPS[appId] ?? []).filter(
      (id) => id !== appId && canManageApp(id) && (matches(appId) || matches(id)),
    )
    return sections.length || (canManageApp(appId) && matches(appId)) ? [{ appId, sections }] : []
  })
  const current = user ? (policy ?? EMPTY_POLICY) : draft
  const disabledApps = effectiveDisabledApps(
    'user',
    current.disabledByDefault,
    user ? overrides : {},
    current.disabledForEveryone,
  )

  const renderRow = (id: AppId, parentId?: AppId) => {
    const app = APP_CATALOG[id]
    const locked = current.disabledForEveryone.includes(id)
    const inherited = !current.disabledByDefault.includes(id)
    const enabled = accountCanUseApp({ role: 'user', disabledApps }, id)
    const blockedBy = parentId && disabledApps.includes(parentId) ? APP_CATALOG[parentId].name : null
    const value = user
      ? overrides[id] === undefined
        ? 'default'
        : overrides[id]
          ? 'enabled'
          : 'disabled'
      : locked
        ? 'everyone'
        : inherited
          ? 'enabled'
          : 'disabled'
    const status =
      locked && user
        ? 'Disabled for everyone'
        : blockedBy
          ? `Unavailable while ${blockedBy} is disabled`
          : !enabled && value === 'enabled'
            ? 'All sections are disabled'
            : null

    return (
      <div key={id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
        <div className="min-w-0">
          <div className="text-[0.86rem] font-medium">{app.name}</div>
          {status && <div className="text-[0.75rem] text-muted">{status}</div>}
        </div>
        <Select
          aria-label={`${app.name} access`}
          value={value}
          disabled={!!user && locked}
          onChange={(e) => change(id, e.target.value)}
        >
          {user && <option value="default">Default ({inherited ? 'enabled' : 'disabled'})</option>}
          <option value="enabled">{user ? 'Enabled' : 'Enabled by default'}</option>
          <option value="disabled">{user ? 'Disabled' : 'Disabled by default'}</option>
          {!user && canDisableSectionForEveryone(id) && <option value="everyone">Disabled for everyone</option>}
        </Select>
      </div>
    )
  }

  return (
    <div className={user ? 'space-y-3' : 'mx-auto max-w-3xl space-y-4 p-6 @max-2xl/app:p-4'}>
      <div>
        <h2 className="text-[1.15rem] font-semibold">{user ? 'App access' : 'Default app access'}</h2>
        <p className="mt-1 text-[0.82rem] text-muted">
          {user
            ? 'Set access for this account or use the server defaults. Sections disabled for everyone cannot be overridden.'
            : 'Set defaults for regular accounts. Choose Disabled for everyone to turn off a section for regular accounts and superusers.'}{' '}
          Disabling a section keeps its saved data.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-[0.84rem] text-red-400">
          {error}
        </p>
      )}
      {!policy ? (
        <p className="text-[0.84rem] text-faint">{error ? 'Could not load app policy.' : 'Loading app policy...'}</p>
      ) : (
        <>
          <TextInput
            aria-label="Find an app or section"
            placeholder="Find an app or section"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <fieldset disabled={busy} className="space-y-3 disabled:opacity-60">
            <div className="flex flex-wrap gap-2">
              {user && (
                <Button
                  onClick={() => {
                    setOverrides({})
                    setSaved(false)
                  }}
                >
                  Use defaults for all
                </Button>
              )}
              <Button onClick={() => changeAll(true)}>{user ? 'Enable all' : 'Enable all by default'}</Button>
              <Button onClick={() => changeAll(false)}>
                {user ? 'Disable all optional apps' : 'Disable all by default'}
              </Button>
            </div>
            {groups.map(({ appId, sections }) => {
              const name = APP_CATALOG[appId].name
              return (
                <section key={appId} aria-label={name} className="rounded-xl border border-line">
                  {canManageApp(appId) ? (
                    renderRow(appId)
                  ) : (
                    <h3 className="px-3 py-2 text-[0.86rem] font-medium">{name}</h3>
                  )}
                  {sections.length > 0 && (
                    <div className="divide-y divide-line border-t border-line bg-hover/40 pl-3">
                      {sections.map((id) => renderRow(id, appId))}
                    </div>
                  )}
                </section>
              )
            })}
            {groups.length === 0 && <p className="text-[0.84rem] text-faint">No apps or sections match.</p>}
          </fieldset>
          <div className="flex items-center gap-3">
            <Button variant="primary" disabled={busy || !dirty} onClick={() => void save()}>
              {busy ? 'Saving...' : 'Save app access'}
            </Button>
            {dirty && (
              <Button
                disabled={busy}
                onClick={() => {
                  setOverrides(user?.appOverrides ?? {})
                  setDraft(policy)
                  setError(null)
                  setSaved(false)
                }}
              >
                Discard changes
              </Button>
            )}
            {saved && !dirty && (
              <span role="status" className="text-[0.8rem] text-emerald-400">
                Saved
              </span>
            )}
          </div>
          <p className="text-[0.76rem] text-faint">Open sessions receive changes within 30 seconds or when focused.</p>
        </>
      )}
    </div>
  )
}
