import { apiRequest } from '@/os/api'
import { kvGet, kvSet } from '@/os/kv'
import { useState } from 'react'

export const explore = <T>(repo: string, view: string, options: Record<string, string> = {}) =>
  apiRequest<T>(
    `/git/repos/${repo.split('/').map(encodeURIComponent).join('/')}/explore?${new URLSearchParams({ view, ...options })}`,
  )

export function useSaved<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, set] = useState(() => kvGet<T>('foxops.' + key, initial))
  return [
    value,
    (next) => {
      set(next)
      kvSet('foxops.' + key, next)
    },
  ]
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))
export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Runs untrusted computation off the UI thread with no network or DOM access. */
export function isolated(source: string, input: unknown, timeout = 1500): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob(
        [
          `globalThis.fetch = globalThis.WebSocket = globalThis.XMLHttpRequest = globalThis.importScripts = undefined; onmessage = async e => { try { const result = await (${source})(e.data); postMessage({ result }); } catch(e) { postMessage({ error: String(e) }); } };`,
        ],
        { type: 'text/javascript' },
      ),
    )
    const worker = new Worker(url)
    const finish = () => {
      clearTimeout(timer)
      worker.terminate()
      URL.revokeObjectURL(url)
    }
    const timer = setTimeout(() => {
      finish()
      reject(new Error('Execution stopped after timeout.'))
    }, timeout)
    worker.onmessage = (e) => {
      finish()
      if (e.data.error) reject(new Error(e.data.error))
      else resolve(e.data.result)
    }
    worker.onerror = (e) => {
      finish()
      reject(new Error(e.message))
    }
    worker.postMessage(input)
  })
}
