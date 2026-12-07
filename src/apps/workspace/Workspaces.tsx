import { lazy, Suspense, useEffect, useRef, type ComponentType, type LazyExoticComponent } from 'react'
import {
  Activity,
  Bell,
  BookHeart,
  BookOpen,
  BrushCleaning,
  CalendarClock,
  Compass,
  Dumbbell,
  FileText,
  FolderKanban,
  FolderOpen,
  HeartPulse,
  Hourglass,
  Image,
  Info,
  Landmark,
  Lightbulb,
  ListChecks,
  Loader2,
  Moon,
  NotebookPen,
  Pill,
  Sparkles,
  Sprout,
  Target,
} from 'lucide-react'
import { APP_CATALOG, accountCanUseApp, type AppId } from '@shared/apps'
import type { AppParams, AppProps } from '@/os/apps/types'
import { useAccount } from '@/os/auth'
import { fs } from '@/os/fs/service'
import { categoryOf } from '@/os/fs/mime'
import { canLeaveWindow, useWindows } from '@/os/windows/store'
import { AppLayout, type AppSection } from '@/shell/ui/AppLayout'
import { EmptyState } from '@/shell/ui/controls'
import { AppErrorBoundary } from '@/shell/window/AppErrorBoundary'

function view<K extends string>(loader: () => Promise<Record<K, ComponentType<AppProps>>>, name: K) {
  return lazy(() => loader().then((module) => ({ default: module[name] })))
}

type WorkspaceSection = AppSection & { source: AppId; component: LazyExoticComponent<ComponentType<AppProps>> }

const SECTIONS: Partial<Record<AppId, WorkspaceSection[]>> = {
  home: [
    {
      id: 'overview',
      label: 'Overview',
      description: 'A little clarity for the day ahead.',
      icon: Compass,
      source: 'spotlight',
      component: view(() => import('../spotlight/SpotlightApp'), 'SpotlightApp'),
    },
    {
      id: 'activity',
      label: 'Activity',
      description: 'Look back at the things you have been doing.',
      icon: Activity,
      source: 'stats',
      component: view(() => import('../stats/StatsApp'), 'StatsApp'),
    },
    {
      id: 'suggestions',
      label: 'Suggestions',
      description: 'Find a small place to start.',
      icon: Sparkles,
      source: 'random',
      component: view(() => import('../random/RandomApp'), 'RandomApp'),
    },
  ],
  notebook: [
    {
      id: 'notes',
      label: 'Notes',
      description: 'Make room for what is on your mind.',
      icon: NotebookPen,
      source: 'notes',
      component: view(() => import('../notes/NotesApp'), 'NotesApp'),
    },
    {
      id: 'journal',
      label: 'Journal',
      description: 'A place to pause and write about your day.',
      icon: BookOpen,
      source: 'journal',
      component: view(() => import('../journal/JournalApp'), 'JournalApp'),
    },
    {
      id: 'ideas',
      label: 'Ideas',
      description: 'Catch a thought. Give it room to grow.',
      icon: Lightbulb,
      source: 'ideas',
      component: view(() => import('../ideas/IdeasApp'), 'IdeasApp'),
    },
    {
      id: 'garden',
      label: 'Garden',
      description: 'A different view of the same ideas.',
      icon: Sprout,
      source: 'garden',
      component: view(() => import('../garden/GardenApp'), 'GardenApp'),
    },
  ],
  planner: [
    {
      id: 'tasks',
      label: 'Tasks',
      description: 'Keep the little things in one place.',
      icon: Bell,
      source: 'reminders',
      group: 'Everyday',
      component: view(() => import('../reminders/RemindersApp'), 'RemindersApp'),
    },
    {
      id: 'appointments',
      label: 'Appointments',
      description: 'Know what is coming up and arrive prepared.',
      icon: CalendarClock,
      source: 'appointments',
      group: 'Everyday',
      component: view(() => import('../appointments/AppointmentsApp'), 'AppointmentsApp'),
    },
    {
      id: 'routines',
      label: 'Routines',
      description: 'Make everyday responsibilities a little easier.',
      icon: ListChecks,
      source: 'routines',
      group: 'Everyday',
      component: view(() => import('../routines/RoutinesApp'), 'RoutinesApp'),
    },
    {
      id: 'projects',
      label: 'Projects',
      description: 'Give bigger plans a home and a next step.',
      icon: FolderKanban,
      source: 'projects',
      group: 'Longer term',
      component: view(() => import('../projects/ProjectsApp'), 'ProjectsApp'),
    },
    {
      id: 'goals',
      label: 'Goals',
      description: 'Build progress at your own pace.',
      icon: Target,
      source: 'goals',
      group: 'Longer term',
      component: view(() => import('../goals/GoalsApp'), 'GoalsApp'),
    },
    {
      id: 'quick-routine',
      label: 'Quick Routine',
      description: 'Take a few minutes to reset your space.',
      icon: BrushCleaning,
      source: 'reset',
      group: 'Longer term',
      component: view(() => import('../reset/ResetApp'), 'ResetApp'),
    },
  ],
  memories: [
    {
      id: 'moments',
      label: 'Moments',
      description: 'Keep the moments that matter to you.',
      icon: BookHeart,
      source: 'memories',
      component: view(() => import('../memories/MemoriesApp'), 'MemoriesApp'),
    },
    {
      id: 'collections',
      label: 'Collections',
      description: 'Bring meaningful things together.',
      icon: Landmark,
      source: 'museum',
      component: view(() => import('../museum/MuseumApp'), 'MuseumApp'),
    },
    {
      id: 'letters',
      label: 'Future Letters',
      description: 'Leave something for your future self.',
      icon: Hourglass,
      source: 'capsules',
      component: view(() => import('../capsules/CapsulesApp'), 'CapsulesApp'),
    },
  ],
  health: [
    {
      id: 'wellbeing',
      label: 'Wellbeing',
      description: 'Check in with yourself and find a moment of calm.',
      icon: HeartPulse,
      source: 'wellbeing',
      component: view(() => import('../wellbeing/WellbeingApp'), 'WellbeingApp'),
    },
    {
      id: 'sleep',
      label: 'Sleep',
      description: 'Log your nights and see how your sleep changes over time.',
      icon: Moon,
      source: 'sleep',
      component: view(() => import('../sleep/SleepApp'), 'SleepApp'),
    },
    {
      id: 'medications',
      label: 'Medications',
      description: 'Keep track of your medications and refills.',
      icon: Pill,
      source: 'medications',
      component: view(() => import('../medications/MedicationsApp'), 'MedicationsApp'),
    },
    {
      id: 'workouts',
      label: 'Workouts',
      description: 'Plan movement and look back on your progress.',
      icon: Dumbbell,
      source: 'workouts',
      component: view(() => import('../workouts/WorkoutsApp'), 'WorkoutsApp'),
    },
  ],
  files: [
    {
      id: 'browse',
      label: 'Browse',
      description: 'A home for your documents and attachments.',
      icon: FolderOpen,
      source: 'files',
      component: view(() => import('../files/FilesApp'), 'FilesApp'),
    },
    {
      id: 'editor',
      label: 'Text Editor',
      description: 'Read and edit your text files.',
      icon: FileText,
      source: 'editor',
      component: view(() => import('../editor/EditorApp'), 'EditorApp'),
    },
    {
      id: 'preview',
      label: 'Image Viewer',
      description: 'Take a closer look at your pictures.',
      icon: Image,
      source: 'viewer',
      component: view(() => import('../viewer/ViewerApp'), 'ViewerApp'),
    },
    {
      id: 'details',
      label: 'Details',
      description: 'File information, all in one place.',
      icon: Info,
      source: 'properties',
      component: view(() => import('../properties/PropertiesApp'), 'PropertiesApp'),
    },
  ],
}

function Workspace({ appId, windowId, params }: AppProps & { appId: AppId }) {
  const remembered = useRef<Record<string, AppParams>>({})
  const account = useAccount((state) => state.user)
  const allSections = SECTIONS[appId]!
  const sections = allSections.filter((section) => accountCanUseApp(account, section.source))
  let requested = params.section
  if (appId === 'files' && requested === 'browse' && typeof params.path === 'string') {
    const file = fs.stat(params.path)
    if (file?.kind === 'file') requested = categoryOf(file.mime) === 'image' ? 'preview' : 'editor'
  }
  const section = sections.find((item) => item.id === requested) ?? sections[0]
  const requestedSection = allSections.find((item) => item.id === requested)
  useEffect(() => {
    if (!section) return
    if (requestedSection && requestedSection.id !== section.id) {
      delete remembered.current[requestedSection.id]
      useWindows.getState().updateParams(windowId, { section: section.id }, true)
      return
    }
    remembered.current[section.id] = { ...params }
  }, [section, requestedSection, params, windowId])
  const { section: _section, subSection, ...rest } = params
  const childParams = section?.id === requested ? { ...rest, section: subSection } : {}
  const select = async (id: string) => {
    if (id === section?.id || !(await canLeaveWindow(windowId))) return
    useWindows
      .getState()
      .updateParams(windowId, appId === 'files' ? { section: id } : { ...remembered.current[id], section: id }, true)
  }
  const name = APP_CATALOG[appId].name
  if (!section)
    return (
      <EmptyState
        icon={<BookHeart size={28} />}
        title="No sections available"
        hint="Your account does not have access to any sections in this app."
      />
    )
  const View = section.component
  return (
    <AppLayout appId={appId} name={name} sections={sections} value={section.id} onChange={(id) => void select(id)}>
      <AppErrorBoundary key={section.id} appName={section.label}>
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-muted" role="status">
              <Loader2 size={18} className="animate-spin" /> Loading {section.label.toLowerCase()}…
            </div>
          }
        >
          <View windowId={windowId} params={childParams} />
        </Suspense>
      </AppErrorBoundary>
    </AppLayout>
  )
}

export const TodayApp = (props: AppProps) => <Workspace {...props} appId="home" />
export const NotebookApp = (props: AppProps) => <Workspace {...props} appId="notebook" />
export const PlannerApp = (props: AppProps) => <Workspace {...props} appId="planner" />
export const MemoriesWorkspace = (props: AppProps) => <Workspace {...props} appId="memories" />
export const HealthApp = (props: AppProps) => <Workspace {...props} appId="health" />
export const FilesWorkspace = (props: AppProps) => <Workspace {...props} appId="files" />
