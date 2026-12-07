import { AppLayout } from '@/shell/ui/AppLayout'
import { useEffect, useState } from 'react'
import { CalendarClock, Compass, ListChecks, Settings2, Sparkles, UserRound, type LucideIcon } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { useAniList } from '@/os/anime/store'
import { useWindows } from '@/os/windows/store'
import { cn } from '@/lib/format'
import { BrowseSection } from './BrowseSection'
import { ForYouSection } from './ForYouSection'
import { MediaDetail } from './MediaDetail'
import { ProfileSection } from './ProfileSection'
import { ScheduleSection } from './ScheduleSection'
import { SettingsSection } from './SettingsSection'
import { TrackedSection } from './TrackedSection'

type SectionId = 'schedule' | 'tracked' | 'foryou' | 'browse' | 'profile' | 'settings'

const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'tracked', label: 'Tracked', icon: ListChecks },
  { id: 'foryou', label: 'For you', icon: Sparkles },
  { id: 'browse', label: 'Browse', icon: Compass },
  { id: 'profile', label: 'My AniList', icon: UserRound },
  { id: 'settings', label: 'Settings', icon: Settings2 },
]

const isSection = (value: unknown): value is SectionId => SECTIONS.some((s) => s.id === value)

export function AnimeApp({ params, windowId }: AppProps) {
  const [section, setSection] = useState<SectionId>(isSection(params.section) ? params.section : 'schedule')
  const [detail, setDetail] = useState<number | null>(null)
  const status = useAniList((s) => s.status)
  const load = useAniList((s) => s.load)

  useEffect(() => void load(), [load])
  // One-shot deep links (e.g. from the desktop widgets): a section, and optionally a show to open.
  // Cleared once used, so opening the same show again from a widget still works.
  useEffect(() => {
    if (!isSection(params.section) && params.media == null) return
    if (isSection(params.section)) setSection(params.section)
    setDetail(params.media != null && Number.isFinite(Number(params.media)) ? Number(params.media) : null)
    useWindows.getState().updateParams(windowId, { section: undefined, media: undefined })
  }, [params.section, params.media, windowId])

  const open = (id: number) => setDetail(id)
  const go = (id: SectionId) => {
    setDetail(null)
    setSection(id)
  }

  return (
    <AppLayout
      appId="anime"
      name="Anime"
      sections={SECTIONS}
      value={section}
      onChange={go}
      footer={
        status?.viewer &&
        status.connected && (
          <div className="mt-auto flex items-center gap-2 rounded-lg px-2 py-1.5 text-[0.78rem] text-muted">
            {status.viewer.avatar && <img src={status.viewer.avatar} alt="" className="h-6 w-6 rounded-md" />}
            <span className="truncate">{status.viewer.name}</span>
          </div>
        )
      }
    >
      <main className="relative h-full min-w-0 overflow-hidden">
        {/* The section stays mounted (keeping its scroll and filters) but hidden under an open show. */}
        <div className={cn('h-full overflow-y-auto', detail !== null && 'invisible')}>
          {section === 'schedule' && <ScheduleSection onOpen={open} onBrowse={() => go('browse')} />}
          {section === 'tracked' && <TrackedSection onOpen={open} onBrowse={() => go('browse')} />}
          {section === 'foryou' && <ForYouSection onOpen={open} onSettings={() => go('settings')} />}
          {section === 'browse' && <BrowseSection onOpen={open} />}
          {section === 'profile' && <ProfileSection onOpen={open} onSettings={() => go('settings')} />}
          {section === 'settings' && <SettingsSection />}
        </div>
        {detail !== null && <MediaDetail id={detail} onClose={() => setDetail(null)} />}
      </main>
    </AppLayout>
  )
}
