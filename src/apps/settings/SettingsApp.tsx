import { lazy, Suspense, type ComponentType } from 'react'
import { Activity, LayoutDashboard, Loader2, ShieldCheck } from 'lucide-react'
import { accountCanUseApp } from '@shared/apps'
import type { AppProps } from '@/os/apps/types'
import { useAccount } from '@/os/auth'
import { SETTINGS_SECTIONS, type SettingsSectionId } from '@/os/settings/sections'
import { useWindows } from '@/os/windows/store'
import { AppLayout, type AppSection } from '@/shell/ui/AppLayout'
import { AppearanceSection } from './sections/AppearanceSection'
import { ApplicationsSection } from './sections/ApplicationsSection'
import { DataSection } from './sections/DataSection'
import { DesktopSection } from './sections/DesktopSection'
import { PersonalSection } from './sections/PersonalSection'
import { RemindersSection } from './sections/RemindersSection'
import { SystemSection } from './sections/SystemSection'

const SECTION_COMPONENTS: Record<SettingsSectionId, ComponentType> = {
  appearance: AppearanceSection,
  desktop: DesktopSection,
  personal: PersonalSection,
  reminders: RemindersSection,
  system: SystemSection,
  applications: ApplicationsSection,
  data: DataSection,
}

const Widgets = lazy(() => import('../widgets/WidgetsApp').then((module) => ({ default: module.WidgetsApp })))
const Diagnostics = lazy(() => import('../monitor/MonitorApp').then((module) => ({ default: module.MonitorApp })))
const Administration = lazy(() => import('../admin/AdminApp').then((module) => ({ default: module.AdminApp })))
type SectionId = SettingsSectionId | 'widgets' | 'diagnostics' | 'administration'

export function SettingsApp({ params, windowId }: AppProps) {
  const account = useAccount((state) => state.user)
  const sections: AppSection<SectionId>[] = [
    ...SETTINGS_SECTIONS.map((section) => ({ ...section, group: 'Preferences' })),
    ...(accountCanUseApp(account, 'widgets')
      ? [
          {
            id: 'widgets' as const,
            label: 'Widgets',
            icon: LayoutDashboard,
            description: 'Make your desktop useful and personal.',
            group: 'Workspace',
          },
        ]
      : []),
    ...(accountCanUseApp(account, 'monitor')
      ? [
          {
            id: 'diagnostics' as const,
            label: 'Diagnostics',
            icon: Activity,
            description: 'Understand how your workspace is running.',
            group: 'Workspace',
          },
        ]
      : []),
    ...(accountCanUseApp(account, 'admin')
      ? [
          {
            id: 'administration' as const,
            label: 'Administration',
            icon: ShieldCheck,
            description: 'Manage accounts, access, and your server.',
            group: 'Administration',
          },
        ]
      : []),
  ]
  const current = sections.find((section) => section.id === params.section) ?? sections[0]
  const select = (section: SectionId) => useWindows.getState().updateParams(windowId, { section }, true)
  const childParams = { ...params, section: params.subSection }
  const Section = SECTION_COMPONENTS[current.id as SettingsSectionId]

  return (
    <AppLayout appId="settings" name="Settings" sections={sections} value={current.id} onChange={select}>
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-muted" role="status">
            <Loader2 size={20} className="animate-spin" />
            <span className="sr-only">Loading settings</span>
          </div>
        }
      >
        {current.id === 'widgets' ? (
          <Widgets windowId={windowId} params={childParams} />
        ) : current.id === 'diagnostics' ? (
          <Diagnostics />
        ) : current.id === 'administration' ? (
          <Administration windowId={windowId} params={childParams} />
        ) : (
          <div className="h-full overflow-y-auto px-6 py-5 @max-2xl/app:px-4">
            <div className="mx-auto max-w-3xl">
              <Section />
            </div>
          </div>
        )}
      </Suspense>
    </AppLayout>
  )
}
