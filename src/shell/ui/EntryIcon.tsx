import {
  Download,
  File,
  FileCode,
  FileText,
  Folder,
  Home,
  Image as ImageIcon,
  Monitor,
  Music,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { categoryOf } from '@/os/fs/mime'
import { extname } from '@/os/fs/path'
import { fs, TRASH_PATH } from '@/os/fs/service'
import type { Entry } from '@/os/fs/types'
import { AppIcon } from './AppIcon'

const FOLDER_ICONS: Record<string, LucideIcon> = {
  '/': Home,
  '/Desktop': Monitor,
  '/Documents': FileText,
  '/Downloads': Download,
  '/Pictures': ImageIcon,
  '/Music': Music,
  [TRASH_PATH]: Trash2,
}

const CODE_EXT = new Set(['js', 'ts', 'json', 'css', 'html', 'xml', 'yml', 'yaml', 'sh'])

export function iconForEntry(entry: Pick<Entry, 'path' | 'kind' | 'mime' | 'name'>): {
  icon: LucideIcon
  tint: string
} {
  if (entry.kind === 'dir') {
    if (entry.path === TRASH_PATH) return { icon: Trash2, tint: '#5f6573' }
    return { icon: FOLDER_ICONS[entry.path] ?? Folder, tint: '#d9873f' }
  }
  switch (categoryOf(entry.mime)) {
    case 'image':
      return { icon: ImageIcon, tint: '#3f9bd9' }
    case 'audio':
      return { icon: Music, tint: '#c254c9' }
    case 'text':
      return CODE_EXT.has(extname(entry.name))
        ? { icon: FileCode, tint: '#4caf86' }
        : { icon: FileText, tint: '#6b7385' }
    default:
      return { icon: File, tint: '#6b7385' }
  }
}

/** File/folder icon. Images show a real thumbnail when `thumbnail` is set. */
export function EntryIcon({ entry, size, thumbnail = false }: { entry: Entry; size: number; thumbnail?: boolean }) {
  if (thumbnail && entry.kind === 'file' && categoryOf(entry.mime) === 'image') {
    return (
      <img
        src={fs.readSync(entry.path)}
        alt=""
        draggable={false}
        className="rounded-md bg-black/20 object-cover ring-1 ring-line"
        style={{ width: size, height: size }}
      />
    )
  }
  const { icon, tint } = iconForEntry(entry)
  return <AppIcon icon={icon} tint={tint} size={size} />
}
