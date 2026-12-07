import type { Routine } from '@/os/personal/models'
import { careToday } from '@/os/care/services'

/** Steps checked off today (progress from an earlier day doesn't count). */
export function doneToday(routine: Routine): string[] {
  return routine.completedOn === careToday() ? routine.completedSteps : []
}

export function routineProgress(routine: Routine): { done: number; total: number } {
  const enabled = routine.steps.filter((s) => s.enabled)
  const done = doneToday(routine).filter((id) => enabled.some((s) => s.id === id)).length
  return { done, total: enabled.length }
}
