import { categoryOf } from '@/os/fs/mime'
import { fs } from '@/os/fs/service'
import type { MuseumExhibit, MuseumItem } from '@/os/personal/models'
import { memoryStore } from '@/os/personal/stores'

export function isImagePath(path: string): boolean {
  const entry = fs.stat(path)
  return !!entry && entry.kind === 'file' && categoryOf(entry.mime) === 'image'
}

/** Image to show for an item, if it has one. */
export function itemImage(item: MuseumItem): string | null {
  if (item.kind === 'file') return isImagePath(item.path) ? item.path : null
  if (item.kind === 'memory') return memoryStore.get(item.memoryId)?.images.find(isImagePath) ?? null
  return null
}

/** Cover image: the chosen cover, else the first image found in the exhibit. */
export function exhibitCover(exhibit: MuseumExhibit): string | null {
  if (exhibit.cover && isImagePath(exhibit.cover)) return exhibit.cover
  for (const item of exhibit.items) {
    const image = itemImage(item)
    if (image) return image
  }
  return null
}

/** Deterministic hue from an id, for the patterned placeholder covers. */
export function hueFor(id: string): number {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

export function placeholderBackground(id: string): string {
  const hue = hueFor(id)
  return `repeating-linear-gradient(45deg, hsl(${hue} 30% 22% / 0.9) 0 14px, hsl(${hue} 30% 18% / 0.9) 14px 28px), radial-gradient(circle at 30% 30%, hsl(${hue} 50% 40% / 0.5), transparent 60%)`
}
