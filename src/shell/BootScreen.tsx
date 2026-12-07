import { FoxLogo } from './FoxLogo'

export function BootScreen({
  step,
  total,
  label,
  error,
}: {
  step: number
  total: number
  label: string
  error?: string
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-8 bg-[#0c0e14] text-[#e9eaf0]">
      <FoxLogo size={72} className="text-[#ff7a3d]" />
      <div className="flex w-56 flex-col items-center gap-3">
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[#ff7a3d] transition-all duration-300"
            style={{ width: `${(step / total) * 100}%` }}
          />
        </div>
        <div className="text-xs text-[#8b90a0]">{error ? 'Boot failed' : label}</div>
        {error && (
          <pre className="selectable max-w-[80vw] text-center text-xs whitespace-pre-wrap text-red-400">{error}</pre>
        )}
      </div>
    </div>
  )
}
