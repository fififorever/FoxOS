import { useEffect, useState } from 'react'
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import type { AdminUser, TempPassword } from '@shared/admin'
import type { Role } from '@shared/auth'
import { cn, formatBytes } from '@/lib/format'
import { admin } from '@/os/admin'
import { useAccount } from '@/os/auth'
import { notify } from '@/os/notifications/store'
import { dialogs } from '@/os/ui/dialogs'
import { Button, EmptyState, Select, TextInput } from '@/shell/ui/controls'
import { MobileBack } from '@/shell/ui/MobileTabs'
import { Field, ListItem, ListPane, SearchField } from '@/shell/ui/personal'
import { UserPanels } from './UserPanels'

const NEW = '__new__'

function ago(at: number | null) {
  if (!at) return 'never'
  const s = Math.round((Date.now() - at) / 1000)
  if (s < 300) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(at).toLocaleDateString()
}

function Badge({ children, tone }: { children: string; tone: 'accent' | 'red' | 'amber' | 'muted' }) {
  const cls = {
    accent: 'bg-accent/15 text-accent',
    red: 'bg-red-500/15 text-red-400',
    amber: 'bg-amber-500/15 text-amber-400',
    muted: 'bg-hover text-muted',
  }[tone]
  return <span className={cn('rounded-full px-2 py-0.5 text-[0.68rem] font-medium', cls)}>{children}</span>
}

/** Shown once: the admin passes it on, the user must replace it at first sign-in. */
function TempPasswordCard({ result, onDone }: { result: TempPassword; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-3 rounded-2xl bg-accent/10 p-4 ring-1 ring-accent/30">
      <div className="font-semibold">Temporary password for {result.user.username}</div>
      <div className="flex items-center gap-2">
        <code className="selectable flex-1 rounded-lg bg-input px-3 py-2 font-mono text-[1.05rem] tracking-wide">
          {result.password}
        </code>
        <Button
          onClick={async () => {
            await navigator.clipboard?.writeText(result.password).catch(() => undefined)
            setCopied(true)
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="text-[0.8rem] text-muted">
        This is shown only once. Send it to {result.user.username} privately; FoxOS asks them to choose their own
        password the first time they sign in.
      </p>
      <Button variant="primary" onClick={onDone}>
        Done
      </Button>
    </div>
  )
}

function NewUser({ onCreated, onCancel }: { onCreated: (result: TempPassword) => void; onCancel: () => void }) {
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<Role>('user')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      className="max-w-md space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        try {
          onCreated(await admin.create(username.trim().toLowerCase(), role, password))
        } catch (err) {
          setError((err as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2 className="text-[1.15rem] font-semibold">New account</h2>
      <Field label="Username" hint="2 to 32 characters: lowercase letters, digits, - or _">
        <TextInput
          aria-label="Username"
          autoFocus
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoCapitalize="none"
          spellCheck={false}
        />
      </Field>
      <Field label="Role">
        <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="w-full">
          <option value="user">User</option>
          <option value="superuser">Superuser (can manage accounts and the server)</option>
        </Select>
      </Field>
      <Field
        label="Password (optional)"
        hint="Leave blank to generate one. Either way it is temporary: they choose their own at first sign-in."
      >
        <TextInput
          aria-label="Password (optional)"
          type="text"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      {error && <p className="text-[0.84rem] text-red-400">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy || !username.trim()}>
          <UserPlus size={14} /> Create account
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

function UserDetail({
  user,
  isSelf,
  onChanged,
  onRemoved,
  onTemp,
}: {
  user: AdminUser
  isSelf: boolean
  onChanged: (u: AdminUser) => void
  onRemoved: () => void
  onTemp: (t: TempPassword) => void
}) {
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      notify({ title: 'Not changed', message: (err as Error).message, tone: 'error', icon: 'admin' })
    } finally {
      setBusy(false)
    }
  }
  const confirm = (title: string, message: string, confirmLabel: string, danger = false) =>
    dialogs.confirm(title, { message, confirmLabel, danger })
  const superuser = user.role === 'superuser'
  return (
    <div className="@container/user mx-auto max-w-4xl space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[1.3rem] font-semibold">{user.username}</h2>
          {superuser && <Badge tone="accent">superuser</Badge>}
          {user.disabledAt && <Badge tone="red">disabled</Badge>}
          {user.mustChangePassword && <Badge tone="amber">temporary password</Badge>}
          {isSelf && <Badge tone="muted">you</Badge>}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 @min-2xl/user:grid-cols-4">
          {[
            ['Created', new Date(user.createdAt).toLocaleDateString()],
            ['Last active', ago(user.lastSeenAt)],
            ['Signed in', `${user.sessions} session${user.sessions === 1 ? '' : 's'}`],
            ['Storage', formatBytes(user.storageBytes)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-hover/60 p-2.5 ring-1 ring-line">
              <div className="text-[0.68rem] tracking-wide text-faint uppercase">{label}</div>
              <div className="mt-0.5 text-[0.9rem] font-medium">{value}</div>
            </div>
          ))}
        </div>
        {user.disabledAt && (
          <p className="mt-2 text-[0.8rem] text-red-300">
            Disabled {new Date(user.disabledAt).toLocaleString()}. They cannot sign in; their data is kept.
          </p>
        )}
      </div>
      <UserPanels user={user} onChanged={onChanged}>
        {isSelf ? (
          <p className="rounded-xl bg-hover/60 px-3 py-2.5 text-[0.84rem] text-muted ring-1 ring-line">
            This is your account. Change your password or sign out from Settings, System. Another superuser has to
            change your role.
          </p>
        ) : (
          <div className="space-y-2">
            <h3 className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Actions</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const name = await dialogs.prompt(`Rename ${user.username}`, {
                      message: 'Their sign-in username changes; their data and sessions are kept.',
                      confirmLabel: 'Rename',
                    })
                    if (name !== null) onChanged(await admin.rename(user.id, name))
                  })
                }
              >
                Rename account
              </Button>
              <Button
                disabled={busy || user.mustChangePassword}
                onClick={() =>
                  run(async () => {
                    if (
                      await confirm(
                        `Require a new password for ${user.username}?`,
                        'They are signed out everywhere. After signing in with their existing password, they must choose a new one.',
                        'Require password change',
                      )
                    )
                      onChanged(await admin.requirePassword(user.id))
                  })
                }
              >
                Require password change
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (
                      !(await confirm(
                        `Reset ${user.username}'s password?`,
                        'They are signed out everywhere and get a temporary password to replace at their next sign-in.',
                        'Reset password',
                      ))
                    )
                      return
                    const result = await admin.resetPassword(user.id)
                    onChanged(result.user)
                    onTemp(result)
                  })
                }
              >
                <KeyRound size={14} /> Reset password
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const next: Role = superuser ? 'user' : 'superuser'
                    const ok = await confirm(
                      superuser ? `Remove superuser from ${user.username}?` : `Make ${user.username} a superuser?`,
                      superuser
                        ? 'They lose access to Management and LAN hosts in widgets.'
                        : 'Superusers can manage every account, change server settings and reach LAN hosts from widgets.',
                      superuser ? 'Remove superuser' : 'Make superuser',
                      !superuser,
                    )
                    if (ok) onChanged(await admin.setRole(user.id, next))
                  })
                }
              >
                {superuser ? <ShieldOff size={14} /> : <ShieldCheck size={14} />}{' '}
                {superuser ? 'Remove superuser' : 'Make superuser'}
              </Button>
              <Button
                disabled={busy || user.sessions === 0}
                onClick={() =>
                  run(async () => {
                    if (
                      await confirm(
                        `Sign ${user.username} out everywhere?`,
                        'Every device they are signed in on has to sign in again.',
                        'Sign out everywhere',
                      )
                    )
                      onChanged(await admin.signOut(user.id))
                  })
                }
              >
                <LogOut size={14} /> Sign out everywhere
              </Button>
              {user.disabledAt ? (
                <Button disabled={busy} onClick={() => run(async () => onChanged(await admin.enable(user.id)))}>
                  <RotateCcw size={14} /> Enable account
                </Button>
              ) : (
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (
                        await confirm(
                          `Disable ${user.username}?`,
                          'They are signed out everywhere and cannot sign in. Nothing is deleted; you can enable the account again.',
                          'Disable',
                          true,
                        )
                      )
                        onChanged(await admin.disable(user.id))
                    })
                  }
                >
                  <Ban size={14} /> Disable account
                </Button>
              )}
            </div>
            {user.disabledAt && (
              <div className="mt-4 rounded-xl p-3 ring-1 ring-red-500/30">
                <div className="text-[0.86rem] font-semibold text-red-300">Delete permanently</div>
                <p className="mt-0.5 text-[0.8rem] text-muted">
                  Removes the account and all of its data: files, notes, care records, recordings, integrations. This
                  cannot be undone.
                </p>
                <Button
                  variant="danger"
                  className="mt-2"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const typed = await dialogs.prompt(`Delete ${user.username} forever?`, {
                        message: `Type ${user.username} to confirm.`,
                        confirmLabel: 'Delete forever',
                      })
                      if (typed === null) return
                      if (typed.trim() !== user.username)
                        throw new Error('The username did not match. Nothing was deleted.')
                      await admin.remove(user.id, typed.trim())
                      notify({ title: 'Account deleted', message: user.username, icon: 'admin', duration: 3000 })
                      onRemoved()
                    })
                  }
                >
                  <Trash2 size={14} /> Delete forever
                </Button>
              </div>
            )}
          </div>
        )}
      </UserPanels>
    </div>
  )
}

export function UsersSection({ initialUserId }: { initialUserId?: string | null }) {
  const me = useAccount((s) => s.user)
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(initialUserId ?? null)
  const [query, setQuery] = useState('')
  const [temp, setTemp] = useState<TempPassword | null>(null)
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('name')

  const load = () => {
    setError(null)
    return admin.users().then(setUsers, (e: Error) => setError(e.message))
  }
  useEffect(() => void load(), [])

  const replace = (u: AdminUser) => setUsers((list) => list?.map((x) => (x.id === u.id ? u : x)) ?? null)
  const current = users?.find((u) => u.id === selected) ?? null
  const shown = (users ?? [])
    .filter(
      (u) =>
        u.username.includes(query.trim().toLowerCase()) &&
        (filter === 'all' ||
          (filter === 'disabled' && !!u.disabledAt) ||
          (filter === 'enabled' && !u.disabledAt) ||
          (filter === 'superuser' && u.role === 'superuser') ||
          (filter === 'password' && u.mustChangePassword) ||
          (filter === 'inactive' && !u.disabledAt && (!u.lastSeenAt || Date.now() - u.lastSeenAt > 30 * 86400_000))),
    )
    .sort((a, b) =>
      sort === 'storage'
        ? b.storageBytes - a.storageBytes
        : sort === 'seen'
          ? (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0)
          : sort === 'created'
            ? b.createdAt - a.createdAt
            : a.username.localeCompare(b.username),
    )

  return (
    <div className="flex h-full min-w-0 flex-1">
      <ListPane
        narrowHidden={selected !== null || temp !== null}
        header={
          <>
            <div className="flex gap-2">
              <Button variant="primary" className="flex-1" onClick={() => (setTemp(null), setSelected(NEW))}>
                <Plus size={15} /> New account
              </Button>
              <Button aria-label="Refresh accounts" onClick={() => void load()}>
                <RefreshCw size={14} />
              </Button>
            </div>
            <SearchField value={query} onChange={setQuery} placeholder="Find an account" />
            <Select
              aria-label="Filter accounts"
              className="w-full"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All accounts</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
              <option value="superuser">Superusers</option>
              <option value="password">Password change required</option>
              <option value="inactive">Inactive for 30 days</option>
            </Select>
            <Select
              aria-label="Sort account list"
              className="w-full"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="name">Name A–Z</option>
              <option value="seen">Recently seen</option>
              <option value="storage">Most storage</option>
              <option value="created">Newest accounts</option>
            </Select>
          </>
        }
        footer={
          users
            ? `${users.length} account${users.length === 1 ? '' : 's'} · ${users.filter((u) => u.role === 'superuser').length} superuser`
            : undefined
        }
      >
        {error && <p className="p-2 text-[0.8rem] text-red-400">{error}</p>}
        {!users && !error && (
          <p role="status" className="p-2 text-[0.8rem] text-faint">
            Loading accounts…
          </p>
        )}
        {users && !shown.length && <p className="p-2 text-[0.8rem] text-faint">No accounts match.</p>}
        {shown.map((u) => (
          <ListItem
            key={u.id}
            selected={u.id === selected}
            onClick={() => (setTemp(null), setSelected(u.id))}
            title={
              <span className={cn('flex items-center gap-1.5', u.disabledAt !== null && 'opacity-60')}>
                {u.username}
                {u.role === 'superuser' && <ShieldCheck size={13} className="text-accent" />}
                {u.id === me?.id && <span className="text-[0.7rem] font-normal text-faint">(you)</span>}
              </span>
            }
            meta={u.disabledAt ? 'disabled' : `active ${ago(u.lastSeenAt)}`}
          />
        ))}
      </ListPane>
      <div
        className={cn(
          'min-w-0 flex-1 overflow-y-auto p-6 @max-2xl/app:p-4',
          selected === null && temp === null && '@max-2xl/app:hidden',
        )}
      >
        <MobileBack label="Accounts" className="mb-2" onClick={() => (setTemp(null), setSelected(null))} />
        {temp ? (
          <TempPasswordCard
            result={temp}
            onDone={() => {
              setSelected(temp.user.id)
              setTemp(null)
            }}
          />
        ) : selected === NEW ? (
          <NewUser
            onCancel={() => setSelected(null)}
            onCreated={(result) => {
              setUsers((list) => [...(list ?? []), result.user])
              setTemp(result)
            }}
          />
        ) : current ? (
          <UserDetail
            key={current.id}
            user={current}
            isSelf={current.id === me?.id}
            onChanged={replace}
            onTemp={setTemp}
            onRemoved={() => (setSelected(null), void load())}
          />
        ) : (
          <EmptyState icon={<Users size={30} />} title="Pick an account" hint="Or create a new one." />
        )}
      </div>
    </div>
  )
}
