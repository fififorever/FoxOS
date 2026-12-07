import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Bell, Download, Phone } from 'lucide-react'
import {
  earnedRewards,
  bestWindowCount,
  hasReturnAfterGap,
  hasReturnAfterNeglect,
  neglectedDays,
  resilientStreak,
  weeksWithThreePlus,
  dayKey,
} from '@shared/care/stats'
import { addCalendarDays, getZonedParts } from '@shared/care/timezone'
import type { AppProps } from '@/os/apps/types'
import { useAccount } from '@/os/auth'
import { careToday, seedCrisisContacts, useCareSettings } from '@/os/care/services'
import { checkInStore, copingStore, crisisStore, medLogStore, notificationLogStore } from '@/os/care/stores'
import { launchApp } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { useRecords } from '@/os/personal/recordStore'
import { getSettings } from '@/os/settings/store'
import { useWindowTitle } from '@/os/windows/context'
import { Button } from '@/shell/ui/controls'
import { BreathingExercise } from './Breathing'
import { CheckInCard } from './CheckInCard'
import { EditableList, type FormField } from './EditableList'
import { buildWellbeingPng } from './exportPng'
import { downloadCanvas, stampKey } from '@/lib/exportCanvas'
import { Keepsakes } from './Keepsakes'
import { MoodTrend } from './MoodTrend'
import { promptedDayKeys } from './wellbeing'

const STRATEGY_FIELDS: FormField[] = [
  { key: 'title', label: 'What helps?', placeholder: 'Go for a short walk', required: true, maxLength: 120 },
  {
    key: 'body',
    label: 'Details (optional)',
    placeholder: 'Even 10 minutes around the block helps clear my head...',
    multiline: true,
    maxLength: 2048,
  },
]

const CONTACT_FIELDS: FormField[] = [
  { key: 'name', label: 'Who', placeholder: 'My therapist', required: true, maxLength: 120 },
  { key: 'phone', label: 'Phone', placeholder: '1-209-555-0100', required: true, maxLength: 32, type: 'tel' },
  { key: 'note', label: 'Note (optional)', placeholder: 'Weekdays 9 to 5', maxLength: 512 },
]

/** "1-888-376-6246" -> "tel:18883766246"; keeps + for international, works for 988. */
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[0.74rem] font-semibold tracking-wide text-faint uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Writes a new sort order for a reordered list. */
function reorder<T extends { id: string; sortOrder: number }>(
  store: { update: (id: string, change: Partial<T>) => unknown },
  ordered: T[],
) {
  ordered.forEach(
    (item, index) => item.sortOrder !== index && store.update(item.id, { sortOrder: index } as Partial<T>),
  )
}

/**
 * Wellbeing: a support-first surface. Daily check-in first, then the coping toolkit,
 * always-visible crisis resources, trends and earned keepsakes.
 */
export function WellbeingApp(_props: AppProps) {
  useWindowTitle('Wellbeing')
  const timezone = useCareSettings((s) => s.settings.timezone)
  const reminderOn = useCareSettings((s) => s.settings.notifyCheckIn)
  const account = useAccount((s) => s.user)
  const checkIns = useRecords(checkInStore)
  const strategies = useRecords(copingStore)
  const contacts = useRecords(crisisStore)
  const medLogs = useRecords(medLogStore)
  const notifications = useRecords(notificationLogStore)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    void seedCrisisContacts()
    void notificationLogStore.refresh()
  }, [])

  const today = careToday()
  const todayCheckIn = checkIns.find((c) => c.day === today) ?? null

  const { neglected, recentNeglected, rewards } = useMemo(() => {
    const checkInKeys = checkIns.map((c) => c.day)
    const allNeglected = neglectedDays(promptedDayKeys(notifications, timezone), checkInKeys, today)
    const cutoff = dayKey(addCalendarDays(getZonedParts(new Date(), timezone), -89))
    // Reward predicates are computed on read, exactly as MedReminder's summary endpoint did.
    const takenKeys = [
      ...new Set(
        medLogs.filter((l) => l.status === 'TAKEN').map((l) => dayKey(getZonedParts(new Date(l.takenAt), timezone))),
      ),
    ].sort()
    const activeDays = new Set([...takenKeys, ...checkInKeys])
    const rewards = earnedRewards({
      takenDayCount: takenKeys.length,
      activeDayCount: activeDays.size,
      bestResilientStreak: resilientStreak(new Set(takenKeys), new Date(), timezone).current,
      hasReturnAfterGap: hasReturnAfterGap(takenKeys),
      checkInCount: checkIns.length,
      distinctMoodLevels: new Set(checkIns.map((c) => c.mood)).size,
      weeksWithThreePlus: weeksWithThreePlus(takenKeys),
      distinctMonths: new Set(takenKeys.map((k) => k.slice(0, 7))).size,
      hasReturnAfterNeglect: hasReturnAfterNeglect(allNeglected, checkInKeys),
      hardDayLogged: checkIns.some((c) => c.mood <= 2),
      bestCheckInRhythm: bestWindowCount(checkInKeys, 14),
      noteCount: checkIns.filter((c) => c.note.trim().length > 0).length,
      sleepLoggedCount: checkIns.filter((c) => c.sleep !== null).length,
      hasCompleteCheckIn: checkIns.some((c) => c.sleep !== null && c.energy !== null && c.anxiety !== null),
      strategyCount: strategies.length,
      checkInMonths: new Set(checkInKeys.map((k) => k.slice(0, 7))).size,
    })
    return { neglected: allNeglected, recentNeglected: allNeglected.filter((k) => k >= cutoff), rewards }
  }, [checkIns, notifications, medLogs, strategies.length, timezone, today])

  const exportPng = async () => {
    setExporting(true)
    try {
      const name = account?.username ?? getSettings().userName
      await downloadCanvas(
        buildWellbeingPng(checkIns, neglected, { name, timezone }),
        `wellbeing-30d-${stampKey()}.png`,
      )
    } catch (error) {
      console.error('PNG export failed', error)
      notify({
        title: 'Export failed',
        message: 'The export could not be generated. Please try again.',
        tone: 'error',
        icon: 'wellbeing',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-7 px-6 py-6 @max-2xl/app:px-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-[1.3rem] font-semibold">Wellbeing</h1>
            <p className="text-[0.8rem] text-faint">A place to check in with yourself. Nothing here is scored.</p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              onClick={() => launchApp('settings', { section: 'reminders' })}
              title="Daily check-in reminders"
            >
              <Bell size={14} /> {reminderOn ? 'Reminder on' : 'Daily check-in reminders'}
            </Button>
            <Button onClick={() => void exportPng()} disabled={exporting}>
              <Download size={14} /> {exporting ? 'Exporting...' : 'Export 30d'}
            </Button>
          </div>
        </header>

        <Section title="Today's check-in">
          {/* Remount when today's record appears or the day rolls over. */}
          <CheckInCard key={`${today}-${todayCheckIn ? 'done' : 'new'}`} today={todayCheckIn} />
        </Section>

        <Section title="Coping toolkit">
          <BreathingExercise />
          <div className="rounded-xl border border-line bg-hover/40 p-4">
            <h3 className="mb-3 text-[0.88rem] font-semibold">My coping strategies</h3>
            <EditableList
              items={strategies}
              fields={STRATEGY_FIELDS}
              addLabel="+ Add strategy"
              saveLabel="Add strategy"
              emptyText="Write down what helps when things get hard. Future you will thank you."
              deleteTitle={(s) => `Delete "${s.title}"?`}
              onCreate={(v) => copingStore.create({ title: v.title, body: v.body, sortOrder: strategies.length })}
              onUpdate={(s, v) => copingStore.update(s.id, { title: v.title, body: v.body })}
              onDelete={(s) => copingStore.remove(s.id)}
              onReorder={(ordered) => reorder(copingStore, ordered)}
              renderItem={(s) => (
                <div className="px-3.5 py-2.5">
                  <p className="text-[0.86rem] font-medium">{s.title}</p>
                  {s.body && <p className="selectable mt-1 text-[0.78rem] whitespace-pre-wrap text-faint">{s.body}</p>}
                </div>
              )}
            />
          </div>
        </Section>

        <Section title="Crisis resources">
          <div className="rounded-xl border border-line bg-hover/40 p-4">
            <h3 className="text-[0.88rem] font-semibold">If you need support right now</h3>
            <p className="mb-3 text-[0.76rem] text-faint">
              These lines are here for you, any time. Select one to call.
            </p>
            <EditableList
              items={contacts}
              fields={CONTACT_FIELDS}
              addLabel="+ Add contact"
              saveLabel="Add contact"
              emptyText="Add the people and lines you'd want within reach on a hard day."
              deleteTitle={(c) => `Remove ${c.name} from your crisis contacts?`}
              onCreate={(v) =>
                crisisStore.create({ name: v.name, phone: v.phone, note: v.note, sortOrder: contacts.length })
              }
              onUpdate={(c, v) => crisisStore.update(c.id, { name: v.name, phone: v.phone, note: v.note })}
              onDelete={(c) => crisisStore.remove(c.id)}
              onReorder={(ordered) => reorder(crisisStore, ordered)}
              renderItem={(c) => (
                <a
                  href={telHref(c.phone)}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 hover:bg-hover"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[0.86rem] font-medium">{c.name}</span>
                    {c.note && <span className="block truncate text-[0.76rem] text-faint">{c.note}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[0.86rem] font-semibold text-accent">
                    <Phone size={13} /> {c.phone}
                  </span>
                </a>
              )}
            />
          </div>
        </Section>

        <Section title="Wellbeing trends">
          <MoodTrend checkIns={checkIns} neglectedDays={recentNeglected} timezone={timezone} />
        </Section>

        {rewards.length > 0 && (
          <Section title="Your keepsakes">
            <Keepsakes rewards={rewards} />
          </Section>
        )}
      </div>
    </div>
  )
}
