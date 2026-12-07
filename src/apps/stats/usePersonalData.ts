import { useEffect, useState } from 'react'
import { useNotes } from '@/os/notes/store'
import { loadPersonalData } from '@/os/personal/services'
import * as stores from '@/os/personal/stores'
import { CARE_STORES, ENGINE_STORES } from '@/os/care/stores'

/**
 * Loads every personal store and returns [ready, version]. The version changes whenever any
 * personal record (or note) changes, so derived views can recompute.
 */
export function usePersonalData(): [boolean, number] {
  const [ready, setReady] = useState(false)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let alive = true
    void loadPersonalData().then(() => alive && setReady(true))
    const bump = () => setVersion((v) => v + 1)
    const unsubscribers = [
      ...Object.values(stores).map((store) => store.subscribe(bump)),
      ...CARE_STORES.map((store) => store.subscribe(bump)),
      ...ENGINE_STORES.map((store) => store.subscribe(bump)),
      useNotes.subscribe(bump),
    ]
    return () => {
      alive = false
      unsubscribers.forEach((u) => u())
    }
  }, [])
  return [ready, version]
}
