import { useEffect, useState } from 'react'
import { ChartNoAxesCombined, LayoutGrid, MailWarning, ScrollText, Server, Users, type LucideIcon } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { useWindows } from '@/os/windows/store'
import { AppLayout } from '@/shell/ui/AppLayout'
import { AuditSection, DeliveriesSection } from './LogSections'
import { ServerSection } from './ServerSection'
import { UsersSection } from './UsersSection'
import { AppAccessSection } from './AppAccessSection'
import { InsightsSection } from './InsightsSection'

type SectionId = 'insights' | 'users' | 'apps' | 'server' | 'audit' | 'deliveries'

const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'insights', label: 'Insights', icon: ChartNoAxesCombined },
  { id: 'users', label: 'Accounts', icon: Users },
  { id: 'apps', label: 'App access', icon: LayoutGrid },
  { id: 'server', label: 'Server', icon: Server },
  { id: 'audit', label: 'Audit log', icon: ScrollText },
  { id: 'deliveries', label: 'Failed deliveries', icon: MailWarning },
]

/** Superusers only: accounts, server settings and health, and the audit trail. */
export function AdminApp({ params, windowId }: AppProps) {
  const [section, setSection] = useState<SectionId>(
    SECTIONS.some((s) => s.id === params.section) ? (params.section as SectionId) : 'insights',
  )
  const [userId, setUserId] = useState<string | null>(typeof params.userId === 'string' ? params.userId : null)
  useEffect(() => {
    if (SECTIONS.some((item) => item.id === params.section)) setSection(params.section as SectionId)
    if (typeof params.userId === 'string') setUserId(params.userId)
  }, [params.section, params.userId])
  const select = (id: SectionId) => {
    setSection(id)
    useWindows.getState().updateParams(windowId, { subSection: id })
  }
  return (
    <AppLayout appId="admin" name="Administration" sections={SECTIONS} value={section} onChange={select}>
      <main className="h-full min-w-0 overflow-y-auto">
        {section === 'insights' && (
          <InsightsSection
            onOpenUser={(id) => {
              setUserId(id)
              select('users')
            }}
          />
        )}
        {section === 'users' && <UsersSection initialUserId={userId} />}
        {section === 'apps' && <AppAccessSection />}
        {section === 'server' && <ServerSection />}
        {section === 'audit' && <AuditSection />}
        {section === 'deliveries' && <DeliveriesSection />}
      </main>
    </AppLayout>
  )
}
