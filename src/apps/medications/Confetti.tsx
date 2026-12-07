import { useEffect, useMemo } from 'react'

const COLORS = ['#f9a8d4', '#f79ac8', '#f472b6', '#ee5fa7', '#ffffff']
const PIECES = 60
const MAX_DURATION_MS = 3500

/** Zero-dependency confetti burst for streak milestones (ported from MedReminder). Covers the app window. */
export function Confetti({ onDone }: { onDone: () => void }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, () => ({
        left: Math.random() * 100,
        size: 6 + Math.random() * 6,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        delayMs: Math.random() * 800,
        durationMs: 1800 + Math.random() * (MAX_DURATION_MS - 2600),
        rotate: Math.random() * 360,
      })),
    [],
  )
  useEffect(() => {
    const timeout = setTimeout(onDone, MAX_DURATION_MS + 900)
    return () => clearTimeout(timeout)
  }, [onDone])
  return (
    <div className="pointer-events-none absolute inset-0 z-50 overflow-hidden" aria-hidden>
      <style>{`@keyframes fx-confetti-fall { from { transform: translateY(-10%) rotate(0deg); opacity: 1 } to { transform: translateY(110vh) rotate(720deg); opacity: 0.2 } }`}</style>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute top-0 block rounded-sm"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.6,
            backgroundColor: p.color,
            rotate: `${p.rotate}deg`,
            animation: `fx-confetti-fall ${p.durationMs}ms ease-in ${p.delayMs}ms both`,
          }}
        />
      ))}
    </div>
  )
}
