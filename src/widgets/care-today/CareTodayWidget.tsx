import { HeartPulse } from 'lucide-react'
import { launchApp } from '@/os/launch'
import { TodayCare } from '@/apps/spotlight/TodayCare'
import type { WidgetProps } from '../types'
import { WidgetMessage } from '../ui'

export function CareTodayWidget(_props: WidgetProps<Record<string, never>>) {
  return (
    <div className="h-full overflow-auto p-3">
      <TodayCare
        embedded
        empty={
          <WidgetMessage
            icon={<HeartPulse size={22} />}
            title="Nothing due today"
            hint="Doses, appointments and goals show up here."
            action={{ label: 'Open Medications', onClick: () => launchApp('medications') }}
          />
        }
      />
    </div>
  )
}
