import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ImageOff, Maximize, Wallpaper, ZoomIn, ZoomOut } from 'lucide-react'
import type { AppProps } from '@/os/apps/types'
import { categoryOf } from '@/os/fs/mime'
import { basename, dirname } from '@/os/fs/path'
import { fs, useFsVersion } from '@/os/fs/service'
import { notify } from '@/os/notifications/store'
import { useSettings } from '@/os/settings/store'
import { useWindowTitle } from '@/os/windows/context'
import { EmptyState, IconButton } from '@/shell/ui/controls'

export function ViewerApp({ params }: AppProps) {
  useFsVersion((s) => s.version)
  const [path, setPath] = useState(typeof params.path === 'string' ? params.path : null)
  const [zoom, setZoom] = useState<number | null>(null)
  const [naturalWidth, setNaturalWidth] = useState(0)

  useEffect(() => {
    if (typeof params.path === 'string') {
      setPath(params.path)
      setZoom(null)
    }
  }, [params.path])

  const exists = path !== null && fs.exists(path)
  useWindowTitle(exists ? `${basename(path)} · Image Viewer` : 'Image Viewer')

  const siblings = exists
    ? fs
        .listSync(dirname(path))
        .filter((e) => e.kind === 'file' && categoryOf(e.mime) === 'image')
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((e) => e.path)
    : []
  const index = path ? siblings.indexOf(path) : -1
  const step = (delta: number) => {
    if (siblings.length < 2) return
    setPath(siblings[(index + delta + siblings.length) % siblings.length])
    setZoom(null)
  }

  if (!exists)
    return (
      <EmptyState icon={<ImageOff size={30} />} title="No image" hint="Open an image from Files to view it here." />
    )

  const src = fs.readSync(path)
  const setAsWallpaper = () => {
    useSettings.getState().update({ wallpaper: 'custom', customWallpaper: src })
    notify({ title: 'Wallpaper changed', message: basename(path), icon: 'viewer', tone: 'success' })
  }

  return (
    <div
      className="flex h-full flex-col outline-none"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
        if (e.key === '+' || e.key === '=') setZoom((z) => Math.min((z ?? 1) * 1.25, 8))
        if (e.key === '-') setZoom((z) => Math.max((z ?? 1) / 1.25, 0.1))
        if (e.key === '0') setZoom(null)
      }}
    >
      <div className="relative min-h-0 flex-1 overflow-auto bg-black/30">
        {zoom === null ? (
          <img
            src={src}
            alt={basename(path)}
            draggable={false}
            onLoad={(e) => setNaturalWidth(e.currentTarget.naturalWidth)}
            className="absolute inset-0 h-full w-full object-contain p-4"
          />
        ) : (
          <div className="flex min-h-full min-w-fit items-center justify-center p-4">
            <img
              src={src}
              alt={basename(path)}
              draggable={false}
              className="max-w-none"
              style={{ width: naturalWidth * zoom }}
            />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-line px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <IconButton
            aria-label="Previous image"
            title="Previous (←)"
            disabled={siblings.length < 2}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={16} />
          </IconButton>
          <span className="w-14 text-center text-[0.76rem] text-faint tabular-nums">
            {index + 1} / {siblings.length}
          </span>
          <IconButton aria-label="Next image" title="Next (→)" disabled={siblings.length < 2} onClick={() => step(1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
        <div className="flex items-center gap-0.5">
          <IconButton
            aria-label="Zoom out"
            title="Zoom out (-)"
            onClick={() => setZoom((z) => Math.max((z ?? 1) / 1.25, 0.1))}
          >
            <ZoomOut size={16} />
          </IconButton>
          <span className="w-12 text-center text-[0.76rem] text-faint tabular-nums">
            {zoom === null ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </span>
          <IconButton
            aria-label="Zoom in"
            title="Zoom in (+)"
            onClick={() => setZoom((z) => Math.min((z ?? 1) * 1.25, 8))}
          >
            <ZoomIn size={16} />
          </IconButton>
          <IconButton aria-label="Fit to window" title="Fit (0)" active={zoom === null} onClick={() => setZoom(null)}>
            <Maximize size={15} />
          </IconButton>
          <div className="mx-1 h-5 w-px bg-line" />
          <IconButton aria-label="Set as wallpaper" title="Set as wallpaper" onClick={setAsWallpaper}>
            <Wallpaper size={15} />
          </IconButton>
        </div>
      </div>
    </div>
  )
}
