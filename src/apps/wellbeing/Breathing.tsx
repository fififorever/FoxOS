import { useEffect, useState } from 'react'
import { Button } from '@/shell/ui/controls'

// Box breathing: in 4s, hold 4s, out 4s, hold 4s. The circle scales on a 16s loop.
const PHASES = [
  { label: 'Breathe in', seconds: 4 },
  { label: 'Hold', seconds: 4 },
  { label: 'Breathe out', seconds: 4 },
  { label: 'Hold', seconds: 4 },
] as const

const KEYFRAMES = `@keyframes fx-breathe { 0% { transform: scale(0.6) } 25%, 50% { transform: scale(1) } 75%, 100% { transform: scale(0.6) } }`

export function BreathingExercise() {
  const [running, setRunning] = useState(false)
  const [phase, setPhase] = useState(0)
  const [count, setCount] = useState<number>(PHASES[0].seconds)

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      setCount((prev) => {
        if (prev > 1) return prev - 1
        setPhase((p) => (p + 1) % PHASES.length)
        return PHASES[(phase + 1) % PHASES.length].seconds
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [running, phase])

  const toggle = () => {
    setPhase(0)
    setCount(PHASES[0].seconds)
    setRunning(!running)
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-hover/40 px-4 py-6">
      <style>{KEYFRAMES}</style>
      <h3 className="text-[0.88rem] font-semibold">Box breathing</h3>
      <div className="relative flex h-36 w-36 items-center justify-center">
        <div
          className="absolute inset-0 rounded-full bg-accent/25"
          style={running ? { animation: 'fx-breathe 16s ease-in-out infinite' } : { transform: 'scale(0.8)' }}
        />
        <div className="relative flex flex-col items-center">
          <span className="text-[0.86rem] font-semibold">{running ? PHASES[phase].label : 'Ready?'}</span>
          {running && <span className="text-[1.6rem] font-bold tabular-nums">{count}</span>}
        </div>
      </div>
      <p className="max-w-xs text-center text-[0.76rem] text-faint">
        In for 4, hold for 4, out for 4, hold for 4. A few rounds can settle your nervous system.
      </p>
      <Button variant={running ? 'secondary' : 'primary'} onClick={toggle}>
        {running ? 'Stop' : 'Start breathing'}
      </Button>
    </div>
  )
}
