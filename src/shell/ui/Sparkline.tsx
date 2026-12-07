/** Small area chart used by the system monitor and desktop widgets. */
export function Sparkline({
  values,
  max = 1,
  className = 'h-8 w-full',
}: {
  values: number[]
  max?: number
  className?: string
}) {
  if (values.length < 2) return <div className={className} />
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${100 - Math.min(v / max, 1) * 100}`)
    .join(' ')
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={className}>
      <polyline
        points={`0,100 ${points} 100,100`}
        fill="color-mix(in srgb, var(--fx-accent) 18%, transparent)"
        stroke="none"
      />
      <polyline
        points={points}
        fill="none"
        stroke="var(--fx-accent)"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
