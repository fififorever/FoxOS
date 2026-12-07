import { ExternalLink, FileQuestion, Pencil, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { AppProps } from '@/os/apps/types'
import { attempt, isProtected, renameInteractive } from '@/os/fs/actions'
import { categoryOf } from '@/os/fs/mime'
import { dirname, displayPath, isInside } from '@/os/fs/path'
import { fs, TRASH_PATH, useFsVersion } from '@/os/fs/service'
import { openPath } from '@/os/launch'
import { useWindowTitle } from '@/os/windows/context'
import { useWindows } from '@/os/windows/store'
import { formatBytes, formatDate } from '@/lib/format'
import { Button, EmptyState } from '@/shell/ui/controls'
import { EntryIcon } from '@/shell/ui/EntryIcon'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 py-1.5 text-[0.84rem]">
      <span className="text-faint">{label}</span>
      <span className="selectable min-w-0 break-words">{children}</span>
    </div>
  )
}

export function PropertiesApp({ windowId, params }: AppProps) {
  useFsVersion((s) => s.version)
  const path = String(params.path ?? '')
  const entry = fs.stat(path)
  useWindowTitle(entry ? `${entry.name || 'FoxOS'} Properties` : 'Properties')

  if (!entry) return <EmptyState icon={<FileQuestion size={28} />} title="Item no longer exists" hint={path} />

  const contents = entry.kind === 'dir' ? fs.listSync(path).length : null
  const rename = async () => {
    const next = await renameInteractive(path)
    if (next) useWindows.getState().updateParams(windowId, { path: next })
  }

  return (
    <div className="flex h-full flex-col p-5">
      <div className="flex items-center gap-4 border-b border-line pb-4">
        <EntryIcon entry={entry} size={56} thumbnail />
        <div className="min-w-0">
          <div className="truncate text-[1.05rem] font-semibold">{entry.name || 'FoxOS'}</div>
          <div className="text-[0.8rem] text-faint">{entry.kind === 'dir' ? 'Folder' : entry.mime}</div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-3">
        <Row label="Location">{displayPath(dirname(path))}</Row>
        <Row label="Size">
          {formatBytes(fs.sizeOf(path))}
          {contents !== null && ` · ${contents} item${contents === 1 ? '' : 's'}`}
        </Row>
        {entry.kind === 'file' && <Row label="Kind">{categoryOf(entry.mime)}</Row>}
        <Row label="Created">{formatDate(entry.created)}</Row>
        <Row label="Modified">{formatDate(entry.modified)}</Row>
        {entry.trashedFrom && <Row label="Deleted from">{displayPath(entry.trashedFrom)}</Row>}
        {isProtected(path) && <Row label="Protection">System folder (cannot be renamed or deleted)</Row>}
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        {isInside(path, TRASH_PATH) && path !== TRASH_PATH && (
          <Button
            onClick={() =>
              void attempt(() => fs.restore(path)).then(
                (p) => p && useWindows.getState().updateParams(windowId, { path: p }),
              )
            }
          >
            <RotateCcw size={14} /> Restore
          </Button>
        )}
        <Button disabled={isProtected(path)} onClick={() => void rename()}>
          <Pencil size={14} /> Rename
        </Button>
        <Button variant="primary" onClick={() => openPath(path)}>
          <ExternalLink size={14} /> Open
        </Button>
      </div>
    </div>
  )
}
