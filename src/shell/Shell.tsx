import { isMobileLayout } from '@/os/device'
import { DesktopShell } from './DesktopShell'
import { MobileShell } from './mobile/MobileShell'
import { useEffect } from 'react'
import { startAccountRefresh } from '@/os/auth'
import { startActivityTracking } from '@/os/activity'
import { startCare } from '@/os/care/runtime'
import { startCompanion } from '@/os/companion'

/** Desktop or mobile, decided once at load (see os/device.ts). The desktop shell is unchanged by mobile. */
export function Shell() {
  useEffect(startAccountRefresh, [])
  useEffect(startActivityTracking, [])
  useEffect(startCare, [])
  useEffect(startCompanion, [])
  return isMobileLayout() ? <MobileShell /> : <DesktopShell />
}
