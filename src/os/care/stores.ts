import { create } from 'zustand'
import type { CollectionName } from '@shared/storage'
import type {
  Appointment,
  CheckIn,
  CopingStrategy,
  CrisisContact,
  Goal,
  GoalEntry,
  Medication,
  MedicationLog,
  MedicationState,
  NotificationLog,
} from '@shared/care/models'
import { today } from '@/lib/dates'
import { createRecordStore, type ReadOnlyRecordStore } from '../personal/recordStore'
import { storage } from '../storage'

/** User-owned care collections. Apps write these through ./services. */
export const medicationStore = createRecordStore<Medication>('medications', () => ({
  name: '',
  dosage: '',
  instructions: '',
  scheduleKind: 'DAILY',
  times: ['09:00'],
  daysOfWeek: [],
  daysOfMonth: [],
  intervalMinutes: null,
  cronExpression: null,
  startDate: null,
  endDate: null,
  isActive: true,
  allowEarlySameDay: false,
  quantityRemaining: null,
  quantityPerDose: 1,
  refillThresholdDays: 7,
  minIntervalMinutes: null,
  scheduleRev: 1,
}))

export const medLogStore = createRecordStore<MedicationLog>('medlogs', () => ({
  medicationId: '',
  medicationName: '',
  status: 'TAKEN',
  scheduledFor: null,
  takenAt: Date.now(),
  notes: '',
}))

export const appointmentStore = createRecordStore<Appointment>('appointments', () => ({
  title: '',
  startsAt: Date.now() + 86_400_000,
  location: '',
  notes: '',
  cancelled: false,
  reminderOffsets: [1440, 60],
}))

export const goalStore = createRecordStore<Goal>('goals', () => ({
  name: '',
  category: '',
  kind: 'COUNT',
  unitLabel: '',
  volumeUnit: null,
  presets: [],
  reminderTimes: [],
  reminderBaseline: null,
  isActive: true,
  sortOrder: Date.now(),
  targets: [],
}))

export const goalEntryStore = createRecordStore<GoalEntry>('goalentries', () => ({
  goalId: '',
  amount: 0,
  day: today(),
  loggedAt: Date.now(),
}))

export const checkInStore = createRecordStore<CheckIn>('checkins', () => ({
  day: today(),
  mood: 3,
  sleep: null,
  energy: null,
  anxiety: null,
  note: '',
}))

export const copingStore = createRecordStore<CopingStrategy>('coping', () => ({
  title: '',
  body: '',
  sortOrder: Date.now(),
}))

export const crisisStore = createRecordStore<CrisisContact>('crisis', () => ({
  name: '',
  phone: '',
  note: '',
  sortOrder: Date.now(),
}))

// ---- Read-only views of engine-owned collections ------------------------------------

/** Collections only the reminder engine writes. The apps read them and refresh periodically. */
function createReadOnlyStore<T extends { id: string }>(collection: CollectionName): ReadOnlyRecordStore<T> {
  const state = create<{ items: T[]; loaded: boolean }>(() => ({ items: [], loaded: false }))
  const refresh = async () =>
    state.setState({ items: await storage().getAll<T & { [k: string]: unknown }>(collection), loaded: true })
  let loading: Promise<void> | null = null
  return Object.assign(state, {
    collection,
    load: () => (state.getState().loaded ? Promise.resolve() : (loading ??= refresh().finally(() => (loading = null)))),
    refresh,
    get: (id: string) => state.getState().items.find((r) => r.id === id),
  })
}

export const medStateStore = createReadOnlyStore<MedicationState>('medstate')
export const notificationLogStore = createReadOnlyStore<NotificationLog>('notificationlog')

/** Every care store, for loading and refreshing together. */
export const CARE_STORES = [
  medicationStore,
  medLogStore,
  appointmentStore,
  goalStore,
  goalEntryStore,
  checkInStore,
  copingStore,
  crisisStore,
]
export const ENGINE_STORES = [medStateStore, notificationLogStore]
