import { useEffect } from 'react'
import { useShallow } from 'zustand/shallow'
import { useSettings } from '@/os/settings/store'
import { useWindows, workArea } from '@/os/windows/store'
import { Window } from './Window'

/** Renders every open window and keeps the work area in sync with the browser size. */
export function WindowManager() {
  const ids = useWindows(useShallow((s) => s.windows.map((w) => w.id)))
  const taskbarStyle = useSettings((s) => s.settings.taskbarStyle)

  useEffect(() => {
    const sync = () => useWindows.getState().setArea(workArea())
    sync()
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [taskbarStyle])

  const area = useWindows((s) => s.area)
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: area.height }}>
      {ids.map((id) => (
        <div key={id} className="pointer-events-auto">
          <Window id={id} />
        </div>
      ))}
    </div>
  )
}
