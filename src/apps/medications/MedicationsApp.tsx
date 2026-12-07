import { useEffect, useState } from 'react'
import { CalendarCheck, History, Pill } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { medicationStore, medLogStore, medStateStore, notificationLogStore } from '@/os/care/stores'
import { useCareSettings } from '@/os/care/services'
import { useRecords } from '@/os/personal/recordStore'
import { useWindows } from '@/os/windows/store'
import { AppLayout } from '@/shell/ui/AppLayout'
import { HistoryView } from './HistoryView'
import { MedicationsView } from './MedicationsView'
import { TodayView } from './TodayView'

type Tab = 'today' | 'medications' | 'history'

const TABS: { id: Tab; label: string; icon: typeof Pill }[] = [
  { id: 'today', label: 'Today', icon: CalendarCheck },
  { id: 'medications', label: 'Medications', icon: Pill },
  { id: 'history', label: 'History', icon: History },
]

/** MedReminder's medication features: Today (due doses), the medication list and editor, and History. */
export function MedicationsApp({ windowId, params }: AppProps) {
  const meds = useRecords(medicationStore)
  const logs = useRecords(medLogStore)
  const notifications = useRecords(notificationLogStore)
  useRecords(medStateStore)
  useCareSettings((s) => s.settings.timezone)
  const [tab, setTab] = useState<Tab>('today')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createNonce, setCreateNonce] = useState(0)
  const [now, setNow] = useState(Date.now())

  // Pick up engine changes (fired reminders, MISSED logs) and keep relative times fresh.
  useEffect(() => {
    const refresh = () => {
      setNow(Date.now())
      void medStateStore.refresh()
      void medLogStore.refresh()
      void notificationLogStore.refresh()
    }
    refresh()
    const timer = setInterval(refresh, 30_000)
    return () => clearInterval(timer)
  }, [])

  // One-shot launch params: open a medication's editor, or the history view.
  useEffect(() => {
    if (typeof params.id === 'string') {
      setTab('medications')
      setSelectedId(params.id)
    } else if (params.view === 'history') setTab('history')
    else return
    useWindows.getState().updateParams(windowId, { id: undefined, view: undefined })
  }, [params.id, params.view, windowId])

  return (
    <AppLayout appId="medications" name="Medications" sections={TABS} value={tab} onChange={setTab}>
      <div className="h-full min-w-0 overflow-y-auto">
        {tab === 'today' && (
          <TodayView
            meds={meds}
            logs={logs}
            now={now}
            onAdd={() => {
              setTab('medications')
              setSelectedId(null)
              setCreateNonce((n) => n + 1)
            }}
          />
        )}
        {tab === 'medications' && (
          <MedicationsView
            key={createNonce}
            startCreating={createNonce > 0 && !selectedId}
            meds={meds}
            selectedId={selectedId}
            onSelect={setSelectedId}
            now={now}
          />
        )}
        {tab === 'history' && <HistoryView meds={meds} logs={logs} notifications={notifications} now={now} />}
      </div>
    </AppLayout>
  )
}
