import { createRecordStore } from '@/os/personal/recordStore'
import type { BaseRecord } from '@/os/personal/models'
import { careToday } from '@/os/care/services'

export type Workout = BaseRecord & {
  name: string
  sets: number
  amount: number
  unit: string
  notes: string
  archived: boolean
  sourceGoalId?: string
}
export type WorkoutLog = BaseRecord & {
  workoutId: string
  name: string
  sets: number
  amount: number
  unit: string
  day: string
  notes: string
  sourceEntryId?: string
}
export const workoutStore = createRecordStore<Workout>('workouts', () => ({
  name: '',
  sets: 3,
  amount: 25,
  unit: 'reps',
  notes: '',
  archived: false,
}))
export const workoutLogStore = createRecordStore<WorkoutLog>('workoutlogs', () => ({
  workoutId: '',
  name: '',
  sets: 1,
  amount: 1,
  unit: 'reps',
  day: careToday(),
  notes: '',
}))
