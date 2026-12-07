import { useRef, useState } from 'react'
import { Download, Eraser, RotateCcw, Upload } from 'lucide-react'
import { clearBrowserData, downloadArchive, importArchive, resetFoxOS } from '@/os/archive'
import { notify } from '@/os/notifications/store'
import { storage } from '@/os/storage'
import { dialogs } from '@/os/ui/dialogs'
import { formatBytes } from '@/lib/format'
import { Button } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

export function DataSection() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const serverBacked = storage().backend === 'mariadb'

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    try {
      await task()
    } catch (error) {
      notify({
        title: 'Something went wrong',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error',
        icon: 'settings',
        duration: 0,
      })
    } finally {
      setBusy(false)
    }
  }

  const exportData = () =>
    run(async () => {
      const bytes = await downloadArchive()
      notify({
        title: 'Export complete',
        message: `Saved a ${formatBytes(bytes)} FoxOS archive to your computer's downloads.`,
        icon: 'settings',
        tone: 'success',
      })
    })

  const importData = (file: File | undefined) => {
    if (!file) return
    void run(async () => {
      const ok = await dialogs.confirm('Import this archive?', {
        message: `Everything currently in FoxOS (files, notes, settings) will be replaced by "${file.name}". FoxOS will restart.`,
        confirmLabel: 'Import and restart',
        danger: true,
      })
      if (!ok) return
      await importArchive(file)
      location.reload()
    })
  }

  const clearLocal = () =>
    run(async () => {
      const ok = await dialogs.confirm('Clear data stored in this browser?', {
        message: serverBacked
          ? 'Removes the local IndexedDB copy and browser caches. Your data in MariaDB is not affected. FoxOS will restart.'
          : 'FoxOS is currently storing everything in this browser, so this erases all of your files, notes and settings. FoxOS will restart.',
        confirmLabel: 'Clear and restart',
        danger: true,
      })
      if (!ok) return
      await clearBrowserData()
      location.reload()
    })

  const reset = () =>
    run(async () => {
      const ok = await dialogs.confirm('Reset FoxOS?', {
        message: `Permanently deletes every file, note and setting${serverBacked ? ' in your account' : ''} and restores a fresh install. Consider exporting first.`,
        confirmLabel: 'Erase everything',
        danger: true,
      })
      if (!ok) return
      await resetFoxOS()
      location.reload()
    })

  return (
    <>
      <Group
        title="Backup"
        description="Archives are a single JSON file containing settings, desktop layout, notes and the whole virtual filesystem."
      >
        <Row label="Export FoxOS data" hint="Download an archive of everything">
          <Button variant="primary" disabled={busy} onClick={() => void exportData()}>
            <Download size={14} /> Export
          </Button>
        </Row>
        <Row label="Import FoxOS data" hint="Replace everything with an archive">
          <Button disabled={busy} onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Import…
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => importData(e.target.files?.[0])}
          />
        </Row>
      </Group>

      <Group title="Privacy" description={`Your workspace data is stored in ${storage().description}.`}>
        <Row label="Clear local data" hint="Browser-side storage only">
          <Button disabled={busy} onClick={() => void clearLocal()}>
            <Eraser size={14} /> Clear
          </Button>
        </Row>
        <Row label="Reset FoxOS" hint="Erase everything and start over">
          <Button variant="danger" disabled={busy} onClick={() => void reset()}>
            <RotateCcw size={14} /> Reset
          </Button>
        </Row>
      </Group>
    </>
  )
}
