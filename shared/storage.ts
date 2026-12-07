/** Collections persisted by FoxOS. Shared by the browser drivers and the API server. */
export const COLLECTIONS = [
  'fs',
  'notes',
  'kv',
  // Personal data (one collection per record type).
  'journal',
  'memories',
  'ideas',
  'projects',
  'routines',
  'reminders',
  'reminderlists',
  'reminderstate',
  'capsules',
  'snippets',
  'codemuseum',
  'devnotes',
  'devactivity',
  'museum',
  // Care (ported from MedReminder). `*state` and `notificationlog` are written by the reminder engine only.
  'medications',
  'medlogs',
  'medstate',
  'appointments',
  'apptstate',
  'goals',
  'goalentries',
  'goalstate',
  'checkins',
  'sleeplogs',
  'coping',
  'crisis',
  'notificationlog',
  // Desktop widgets placed on the desktop (see shared/widgets.ts).
  'widgets',
  'workouts',
  'workoutlogs',
  // Anime the user tracks for new-episode alerts (see shared/anime.ts).
  'animetracked',
] as const
export type CollectionName = (typeof COLLECTIONS)[number]

export function isCollection(value: string): value is CollectionName {
  return (COLLECTIONS as readonly string[]).includes(value)
}

/** Every persisted record is addressed by a string id. */
export type StoredRecord = { id: string } & Record<string, unknown>

export type StorageUsage = {
  /** Bytes used by FoxOS data, when the backend can report it. */
  usedBytes: number | null
  /** Bytes available to FoxOS, when the backend can report it. */
  quotaBytes: number | null
}

export type HealthResponse = {
  ok: boolean
  backend: 'mariadb'
  serverVersion?: string
  error?: string
}
