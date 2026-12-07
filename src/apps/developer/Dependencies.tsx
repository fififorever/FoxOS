import { LoadingFeedback } from './Feedback'
import { useState } from 'react'
import { apiRequest } from '@/os/api'
import { npmDependencies } from '@shared/dependencies'
import { explore, errorText, useSaved } from './foxops'

type Scan = {
  results: {
    name: string
    version: string
    exact: boolean
    latest: string | null
    outdated: boolean | null
    vulnerabilities: string[] | null
  }[]
  advisoryError: string
  checkedAt: number
}
export function Dependencies({ repo, branch }: { repo: string; branch: string }) {
  const [text, setText] = useSaved('dependency.manifest', '{}')
  const [scan, setScan] = useState<Scan | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [operation, setOperation] = useState('Loading dependency data...')
  const [offset, setOffset] = useState(0)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setOperation('Loading dependency data...')
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const check = async (start: number) => {
    setOperation('Checking installed versions and security advisories...')
    const dependencies = npmDependencies(text)
    if (!dependencies.length) throw new Error('No npm dependencies found.')
    const data = await apiRequest<Scan>('/foxops/dependencies', {
      method: 'POST',
      json: { dependencies: dependencies.slice(start, start + 100) },
    })
    setScan(start && scan ? { ...data, results: [...scan.results, ...data.results] } : data)
    setOffset(start + data.results.length)
  }
  let count = 0
  try {
    count = npmDependencies(text).length
  } catch {
    /* display errors when scanning */
  }
  return (
    <div className="foxops">
      <h2>Dependency Center</h2>
      <p>
        npm registry updates and OSV vulnerability detection. Use package-lock.json for resolved versions and transitive
        packages; version ranges cannot be vulnerability checked.
      </p>
      <div className="ops-row">
        <button
          disabled={busy || !repo}
          onClick={() =>
            void run(async () => {
              const file = await explore<{ content: string }>(repo, 'file', { path: 'package-lock.json', ref: branch })
              setText(file.content)
              setScan(null)
              setOffset(0)
            })
          }
        >
          Load repository lockfile
        </button>
        <button
          disabled={busy || !repo}
          onClick={() =>
            void run(async () => {
              setText((await explore<{ content: string }>(repo, 'file', { path: 'package.json', ref: branch })).content)
              setScan(null)
              setOffset(0)
            })
          }
        >
          Load package.json
        </button>
      </div>
      {busy && <LoadingFeedback label={operation} />}
      <label>
        package.json / package-lock.json
        <textarea
          disabled={busy}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setScan(null)
            setOffset(0)
          }}
        />
      </label>
      <div className="ops-row">
        <button disabled={busy} onClick={() => void run(() => check(0))}>
          {busy ? 'Checking…' : 'Scan dependencies'}
        </button>
        {scan && offset < count && (
          <button disabled={busy} onClick={() => void run(() => check(offset))}>
            Scan next {Math.min(100, count - offset)} packages
          </button>
        )}
        <span>{count} packages; up to 100 per batch</span>
      </div>
      {error && (
        <div className="ops-error" role="alert">
          {error}
        </div>
      )}
      {scan && (
        <>
          <p>
            Checked {new Date(scan.checkedAt).toLocaleString()} · {scan.results.length}/{count} packages
          </p>
          {scan.advisoryError && <p className="ops-error">{scan.advisoryError}</p>}
          <table>
            <thead>
              <tr>
                <th>Package</th>
                <th>Installed / requested</th>
                <th>Latest</th>
                <th>Status</th>
                <th>Vulnerabilities</th>
              </tr>
            </thead>
            <tbody>
              {scan.results.map((d) => (
                <tr key={`${d.name}@${d.version}`}>
                  <td>{d.name}</td>
                  <td>{d.version}</td>
                  <td>{d.latest || 'Unavailable'}</td>
                  <td>
                    {d.outdated === null
                      ? 'Version comparison unavailable'
                      : d.outdated
                        ? 'Update available'
                        : 'Up to date'}
                  </td>
                  <td>
                    {d.vulnerabilities === null
                      ? 'Not checked'
                      : d.vulnerabilities.length
                        ? d.vulnerabilities.map((id) => (
                            <a
                              key={id}
                              className="block text-accent"
                              href={`https://osv.dev/vulnerability/${encodeURIComponent(id)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {id}
                            </a>
                          ))
                        : 'No known advisories'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}
