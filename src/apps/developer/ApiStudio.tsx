import { LoadingFeedback } from './Feedback'
import { useEffect, useRef, useState } from 'react'
import { download, errorText, useSaved } from './foxops'
import { dialogs } from '@/os/ui/dialogs'

type Request = {
  id: string
  name: string
  collection: string
  method: string
  url: string
  headers: string
  body: string
}
type Environment = { id: string; name: string; variables: string }
const blank: Request = {
  id: '',
  name: 'Untitled request',
  collection: 'Default',
  method: 'GET',
  url: 'https://',
  headers: '{}',
  body: '',
}

export function ApiStudio() {
  const [requests, setRequests] = useSaved<Request[]>('api.requests', [])
  const [environments, setEnvironments] = useSaved<Environment[]>('api.environments', [])
  const [environmentId, setEnvironmentId] = useSaved('api.environment', '')
  const [draft, setDraft] = useState<Request>(blank)
  const [response, setResponse] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [connected, setConnected] = useState(false)
  const socket = useRef<WebSocket | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      socket.current?.close()
      controller.current?.abort()
    },
    [],
  )
  const patch = (change: Partial<Request>) => setDraft({ ...draft, ...change })
  const environment = environments.find((e) => e.id === environmentId)
  const interpolate = (text: string) => {
    const variables = JSON.parse(environment?.variables || '{}') as Record<string, unknown>
    return text.replace(/\{\{([\w.-]+)\}\}/g, (_, key: string) => {
      if (!(key in variables)) throw new Error(`Missing environment variable: ${key}`)
      return String(variables[key])
    })
  }
  const save = () => {
    const value = { ...draft, id: draft.id || crypto.randomUUID() }
    setRequests([...requests.filter((r) => r.id !== value.id), value])
    setDraft(value)
  }
  const send = async () => {
    setBusy(true)
    setResponse('')
    const abort = new AbortController()
    controller.current = abort
    const timer = setTimeout(() => abort.abort(), 30000)
    try {
      const url = new URL(interpolate(draft.url))
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use an HTTP or HTTPS URL.')
      const headers = JSON.parse(interpolate(draft.headers)) as Record<string, string>
      if (
        !headers ||
        Array.isArray(headers) ||
        typeof headers !== 'object' ||
        Object.values(headers).some((v) => typeof v !== 'string')
      )
        throw new Error('Headers must be a JSON object of strings.')
      const started = performance.now()
      const result = await fetch(url, {
        method: draft.method,
        headers,
        body: ['GET', 'HEAD'].includes(draft.method) ? undefined : interpolate(draft.body),
        credentials: 'omit',
        signal: abort.signal,
      })
      const reader = result.body?.getReader()
      let text = ''
      let size = 0
      const decoder = new TextDecoder()
      if (reader)
        while (true) {
          const chunk = await reader.read()
          if (chunk.done) break
          size += chunk.value.length
          if (size > 2_000_000) {
            await reader.cancel()
            throw new Error('Response exceeds 2 MB.')
          }
          text += decoder.decode(chunk.value, { stream: true })
        }
      text += decoder.decode()
      try {
        text = JSON.stringify(JSON.parse(text), null, 2)
      } catch {
        /* plain text */
      }
      setResponse(
        `${result.status} ${result.statusText} · ${Math.round(performance.now() - started)} ms · ${size} bytes\n${Array.from(
          result.headers,
        )
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n')}\n\n${text}`,
      )
    } catch (error) {
      setResponse(errorText(error))
    } finally {
      clearTimeout(timer)
      setBusy(false)
    }
  }
  const connect = () => {
    try {
      socket.current?.close()
      const url = new URL(interpolate(draft.url))
      if (!['ws:', 'wss:'].includes(url.protocol)) throw new Error('Use a ws:// or wss:// URL.')
      const ws = new WebSocket(url)
      socket.current = ws
      const append = (line: string) => setResponse((old) => (old + '\n' + line).slice(-100000))
      ws.onopen = () => {
        if (socket.current === ws) setConnected(true)
        append('Connected')
      }
      ws.onmessage = (e) => append(`← ${typeof e.data === 'string' ? e.data : '[binary message]'}`)
      ws.onerror = () => append('WebSocket connection failed')
      ws.onclose = (e) => {
        if (socket.current === ws) setConnected(false)
        append(`Disconnected (${e.code})`)
      }
    } catch (e) {
      setResponse(errorText(e))
    }
  }
  return (
    <div className="foxops">
      <h2>API Studio</h2>
      <p>
        HTTP requests, WebSockets, collections and named environments. Requests run from this browser and follow CORS.
        Saved values sync with your FoxOS account; avoid saving secrets.
      </p>
      <div className="ops-row">
        <select
          aria-label="Saved request"
          value={draft.id}
          onChange={(e) => setDraft(requests.find((r) => r.id === e.target.value) || blank)}
        >
          <option value="">New request</option>
          {requests.map((r) => (
            <option key={r.id} value={r.id}>
              {r.collection} / {r.name}
            </option>
          ))}
        </select>
        <button onClick={save}>Save request</button>
        <button
          disabled={!draft.id}
          onClick={() => {
            setRequests(requests.filter((r) => r.id !== draft.id))
            setDraft(blank)
          }}
        >
          Delete
        </button>
        <button onClick={() => download('foxops-collection.json', JSON.stringify(requests, null, 2))}>Export</button>
        <label>
          Import
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file)
                void file.text().then((text) => {
                  try {
                    const data: unknown = JSON.parse(text)
                    if (
                      !Array.isArray(data) ||
                      data.length > 500 ||
                      data.some(
                        (r) =>
                          !r ||
                          ['name', 'collection', 'method', 'url', 'headers', 'body'].some(
                            (k) => typeof r[k] !== 'string',
                          ),
                      )
                    )
                      throw new Error('Invalid collection')
                    setRequests([...requests, ...data.map((r) => ({ ...r, id: crypto.randomUUID() }))])
                  } catch (error) {
                    setResponse(errorText(error))
                  }
                })
            }}
          />
        </label>
      </div>
      <div className="ops-row">
        <input aria-label="Request name" value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
        <input
          aria-label="Collection"
          value={draft.collection}
          onChange={(e) => patch({ collection: e.target.value })}
        />
        <select aria-label="Environment" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)}>
          <option value="">No environment</option>
          {environments.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <button
          onClick={() =>
            void dialogs.prompt('Environment name').then((name) => {
              if (name?.trim()) {
                const id = crypto.randomUUID()
                setEnvironments([...environments, { id, name: name.trim(), variables: '{}' }])
                setEnvironmentId(id)
              }
            })
          }
        >
          New environment
        </button>
        {environment && (
          <button
            onClick={() => {
              setEnvironments(environments.filter((e) => e.id !== environmentId))
              setEnvironmentId('')
            }}
          >
            Delete environment
          </button>
        )}
      </div>
      {environment && (
        <label>
          Environment variables (JSON); use {'{{variable}}'} in requests
          <textarea
            value={environment.variables}
            onChange={(e) =>
              setEnvironments(
                environments.map((env) => (env.id === environmentId ? { ...env, variables: e.target.value } : env)),
              )
            }
          />
        </label>
      )}
      <div className="ops-row">
        <select aria-label="HTTP method" value={draft.method} onChange={(e) => patch({ method: e.target.value })}>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input
          aria-label="Request URL"
          className="flex-1"
          value={draft.url}
          onChange={(e) => patch({ url: e.target.value })}
        />
        <button disabled={busy} onClick={() => void send()}>
          {busy ? 'Sending...' : 'Send HTTP'}
        </button>
        {busy && <button onClick={() => controller.current?.abort()}>Cancel</button>}
      </div>
      {busy && <LoadingFeedback label="Sending HTTP request and reading response..." />}
      <div className="ops-grid">
        <label>
          Headers (JSON)
          <textarea value={draft.headers} onChange={(e) => patch({ headers: e.target.value })} />
        </label>
        <label>
          Request body
          <textarea value={draft.body} onChange={(e) => patch({ body: e.target.value })} />
        </label>
      </div>
      <div className="ops-row">
        <button onClick={connect} disabled={connected}>
          Connect WebSocket
        </button>
        <button disabled={!connected} onClick={() => socket.current?.close()}>
          Disconnect
        </button>
        <input aria-label="WebSocket message" value={message} onChange={(e) => setMessage(e.target.value)} />
        <button
          disabled={!connected}
          onClick={() => {
            try {
              socket.current?.send(interpolate(message))
              setResponse((old) => (old + '\n→ ' + message).slice(-100000))
            } catch (e) {
              setResponse(errorText(e))
            }
          }}
        >
          Send message
        </button>
      </div>
      <pre role="status">{response || 'Response appears here'}</pre>
    </div>
  )
}
