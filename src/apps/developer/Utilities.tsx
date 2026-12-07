import { useState } from 'react'
import { errorText, isolated, useSaved } from './foxops'

export function JsonStudio() {
  const [left, setLeft] = useSaved('json.left', '{\n  "hello": "FoxOS"\n}')
  const [right, setRight] = useSaved('json.right', '{}')
  const [output, setOutput] = useState('')
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v]) => [k, canonical(v)]),
          )
        : v
  const run = (action: string) => {
    try {
      const value: unknown = JSON.parse(left)
      if (action === 'format') {
        setLeft(JSON.stringify(value, null, 2))
        setOutput('Valid JSON')
      }
      if (action === 'minify') {
        setLeft(JSON.stringify(value))
        setOutput('Valid JSON')
      }
      if (action === 'compare') {
        const other: unknown = JSON.parse(right)
        const changes: string[] = []
        const diff = (a: unknown, b: unknown, path: string) => {
          if (JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))) return
          if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
              diff(
                (a as Record<string, unknown>)[key],
                (b as Record<string, unknown>)[key],
                `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`,
              )
          } else
            changes.push(`${path || '/'}: ${JSON.stringify(a) ?? '(missing)'} → ${JSON.stringify(b) ?? '(missing)'}`)
        }
        diff(value, other, '')
        setOutput(changes.join('\n') || 'Equivalent JSON (object key order ignored)')
      }
    } catch (e) {
      setOutput(errorText(e))
    }
  }
  return (
    <div className="foxops">
      <h2>JSON Studio</h2>
      <p>Format, validate and compare structures. Changes use JSON Pointer paths.</p>
      <div className="ops-grid">
        <label>
          JSON
          <textarea value={left} onChange={(e) => setLeft(e.target.value)} />
        </label>
        <label>
          Compare with
          <textarea value={right} onChange={(e) => setRight(e.target.value)} />
        </label>
      </div>
      <div className="ops-row">
        <button onClick={() => run('format')}>Validate & format</button>
        <button onClick={() => run('minify')}>Minify</button>
        <button onClick={() => run('compare')}>Compare</button>
      </div>
      <pre role="status">{output}</pre>
    </div>
  )
}

export function RegexPlayground() {
  const [pattern, setPattern] = useSaved('regex.pattern', '\\b\\w+\\b')
  const [flags, setFlags] = useSaved('regex.flags', 'g')
  const [text, setText] = useSaved('regex.text', 'Hello FoxOS')
  const [replacement, setReplacement] = useState('$&')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      setOutput(
        JSON.stringify(
          await isolated(
            `({ pattern, flags, text, replacement }) => { const regex = new RegExp(pattern, flags); const matches = []; let m; while ((m = regex.exec(text)) && matches.length < 1000) { matches.push({ match: m[0], index: m.index, groups: m.slice(1), named: m.groups }); if (!regex.global && !regex.sticky) break; if (m[0] === '') regex.lastIndex += regex.unicode && text.codePointAt(regex.lastIndex) > 65535 ? 2 : 1; } return { matches, replaced: text.replace(new RegExp(pattern, flags), replacement), capped: matches.length === 1000 }; }`,
            { pattern, flags, text, replacement },
          ),
          null,
          2,
        ),
      )
    } catch (e) {
      setOutput(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="foxops">
      <h2>Regex Playground</h2>
      <p>JavaScript regular expressions, capture groups, offsets and replacement preview. Execution has a timeout.</p>
      <div className="ops-row">
        <input aria-label="Pattern" value={pattern} onChange={(e) => setPattern(e.target.value)} />
        <input aria-label="Flags" value={flags} onChange={(e) => setFlags(e.target.value)} />
      </div>
      <label>
        Test text
        <textarea value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label>
        Replacement
        <input value={replacement} onChange={(e) => setReplacement(e.target.value)} />
      </label>
      <button disabled={busy} onClick={() => void run()}>
        Test expression
      </button>
      <pre role="status">{output}</pre>
    </div>
  )
}

export function Playground() {
  const [code, setCode] = useSaved('playground', 'console.log("Hello FoxOS");\nreturn 2 + 2;')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const run = () => {
    setBusy(true)
    setOutput('Running…')
    // Opaque origin + CSP isolates user code from the FoxOS account and network.
    const frame = document.createElement('iframe')
    frame.sandbox.add('allow-scripts')
    frame.hidden = true
    const token = crypto.randomUUID()
    const workerSource = `onmessage = async e => { const logs = []; console.log = (...args) => logs.push(args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')); try { const result = await new (Object.getPrototypeOf(async function(){}).constructor)(e.data)(); postMessage({ logs, result }); } catch (e) { postMessage({ logs, error: String(e) }); } };`
    const script = `const worker = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(workerSource)}], { type: 'text/javascript' }))); worker.onmessage = e => parent.postMessage({ token: ${JSON.stringify(token)}, ...e.data }, '*'); worker.onerror = e => parent.postMessage({ token: ${JSON.stringify(token)}, error: e.message }, '*'); worker.postMessage(${JSON.stringify(code).replace(/</g, '\\u003c')});`
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'"><script>${script.replace(/<\/script/gi, '<\\/script')}</script>`
    const finish = (value: string) => {
      clearTimeout(timer)
      window.removeEventListener('message', receive)
      frame.remove()
      setOutput(value)
      setBusy(false)
    }
    const receive = (event: MessageEvent) => {
      if (event.source === frame.contentWindow && event.data?.token === token)
        finish(JSON.stringify(event.data, (key, value) => (key === 'token' ? undefined : value), 2))
    }
    const timer = setTimeout(() => finish('Execution stopped after 2 seconds.'), 2000)
    window.addEventListener('message', receive)
    document.body.append(frame)
  }
  return (
    <div className="foxops">
      <h2>JavaScript Playground</h2>
      <p>
        Run JavaScript in an isolated, temporary worker. Use console.log and return a value. No account, DOM or network
        access.
      </p>
      <textarea aria-label="JavaScript" value={code} onChange={(e) => setCode(e.target.value)} />
      <div className="ops-row">
        <button disabled={busy} onClick={run}>
          Run JavaScript
        </button>
      </div>
      <pre role="status">{output}</pre>
    </div>
  )
}
