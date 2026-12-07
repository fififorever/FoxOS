import { LoadingFeedback } from './Feedback'
import { useEffect, useState } from 'react'
import type { GitStatus } from '@shared/git'
import { apiRequest } from '@/os/api'
import { getGitStatus, invalidateGitConnection } from './gitea'
import { errorText } from './foxops'
import { dialogs } from '@/os/ui/dialogs'

export function GiteaConnection({ onChanged }: { onChanged: () => void }) {
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void getGitStatus(true).then((s) => {
      if (active) {
        setStatus(s)
        setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [])
  const change = async (disconnect = false) => {
    if (
      disconnect &&
      !(await dialogs.confirm('Disconnect your Gitea account?', {
        message: 'Git features will stop using this connection. Your repositories stay on Gitea.',
        confirmLabel: 'Disconnect',
      }))
    )
      return
    setBusy(true)
    setError('')
    try {
      await apiRequest<void>('/git/connection', disconnect ? { method: 'DELETE' } : { method: 'PUT', json: { token } })
      setToken('')
      onChanged()
      invalidateGitConnection()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="foxops">
      <h2>Connections</h2>
      <p>
        Connect your personal Gitea account. Developer Tools, project commits and desktop Git widgets use this
        connection for your FoxOS account only.
      </p>
      {(loading || busy) && (
        <LoadingFeedback label={loading ? 'Checking your Gitea connection...' : 'Updating your Gitea connection...'} />
      )}
      <div className="ops-card">
        <h3>{status?.host || 'Gitea'}</h3>
        <p>
          {status?.available
            ? `Connected as ${status.username}`
            : status?.error || (loading ? 'Checking connection...' : 'Connect using the FoxOS server.')}
        </p>
        <p>
          Your token is encrypted on the server and is never returned to the browser. The Gitea host is configured by
          the server administrator.
        </p>
        {status?.canConfigure === false && (
          <p className="ops-error">
            The server administrator needs to configure WIDGET_SECRET_KEY before tokens can be saved.
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void change()
          }}
        >
          <label>
            Personal access token
            <input
              type="password"
              autoComplete="new-password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={status?.connected ? 'Enter a replacement token' : 'Enter your Gitea token'}
            />
          </label>
          <p>
            Allow account and repository read access for browsing and activity. Branch creation and PR reviews also
            require the corresponding repository write permissions.
          </p>
          <div className="ops-row">
            <button type="submit" disabled={busy || !token.trim() || !status?.canConfigure}>
              {busy ? 'Saving…' : status?.connected ? 'Replace connection' : 'Connect Gitea'}
            </button>
            <button type="button" disabled={busy || !status?.connected} onClick={() => void change(true)}>
              Disconnect
            </button>
          </div>
        </form>
        {error && (
          <div className="ops-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </div>
  )
}
