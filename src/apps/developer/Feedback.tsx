import { useEffect, useState } from 'react'
import { CheckCircle2, LoaderCircle } from 'lucide-react'
import './foxops.css'

export function LoadingFeedback({ label, compact = false }: { label: string; compact?: boolean }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div role="status" className={compact ? 'ops-loading ops-loading-compact' : 'ops-loading'}>
      <LoaderCircle size={compact ? 13 : 17} className="ops-spinner" aria-hidden="true" />
      <span>
        {label}
        {seconds >= 8 && <small className="block text-faint">Still working · {seconds}s elapsed</small>}
      </span>
    </div>
  )
}

export function UpdatedFeedback({ at, label = 'Updated' }: { at: number; label?: string }) {
  return (
    <span role="status" className="ops-updated">
      <CheckCircle2 size={14} aria-hidden="true" />
      {label} {new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
    </span>
  )
}

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <div className="ops-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="ops-card ops-skeleton-card">
          <div className="ops-skeleton w-2/3" />
          <div className="ops-skeleton w-full" />
          <div className="ops-skeleton w-4/5" />
        </div>
      ))}
    </div>
  )
}
