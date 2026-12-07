import { useRef } from 'react'
import { Check, ImagePlus } from 'lucide-react'
import { notify } from '@/os/notifications/store'
import { useSettings, type Density, type ThemeMode } from '@/os/settings/store'
import { ACCENTS, WALLPAPERS, wallpaperBackground } from '@/os/settings/wallpapers'
import { cn } from '@/lib/format'
import { Segmented, Switch } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

const MAX_WALLPAPER_BYTES = 8 * 1024 * 1024

export function AppearanceSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  const fileRef = useRef<HTMLInputElement>(null)

  const uploadWallpaper = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/'))
      return notify({ title: 'Not an image', message: file.name, tone: 'error', icon: 'settings' })
    if (file.size > MAX_WALLPAPER_BYTES)
      return notify({
        title: 'Image too large',
        message: 'Choose an image under 8 MB.',
        tone: 'error',
        icon: 'settings',
      })
    const reader = new FileReader()
    reader.onload = () => update({ wallpaper: 'custom', customWallpaper: String(reader.result) })
    reader.readAsDataURL(file)
  }

  const swatch = (id: string, name: string) => (
    <button
      key={id}
      type="button"
      onClick={() => update({ wallpaper: id })}
      className={cn(
        'group relative overflow-hidden rounded-lg ring-2 transition',
        settings.wallpaper === id ? 'ring-accent' : 'ring-transparent hover:ring-line-strong',
      )}
      title={name}
    >
      <div className="aspect-video w-full" style={{ background: wallpaperBackground(id, settings.customWallpaper) }} />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1 text-left text-[0.72rem] font-medium text-white">
        {name}
      </div>
      {settings.wallpaper === id && (
        <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-accent-fg">
          <Check size={12} />
        </span>
      )}
    </button>
  )

  return (
    <>
      <Group title="Wallpaper">
        <div className="grid grid-cols-4 gap-2.5 p-3">
          {WALLPAPERS.map((w) => swatch(w.id, w.name))}
          {settings.customWallpaper && swatch('custom', 'Custom')}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex aspect-video flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong text-[0.74rem] text-muted hover:border-accent hover:text-fg"
          >
            <ImagePlus size={18} />
            Upload image
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => uploadWallpaper(e.target.files?.[0])}
          />
        </div>
        <p className="px-4 pb-3 text-[0.74rem] text-faint">
          Tip: any picture in FoxOS can be set as wallpaper from the Image Viewer.
        </p>
      </Group>

      <Group title="Theme">
        <Row label="Mode" hint="System follows your computer's light/dark preference">
          <Segmented<ThemeMode>
            value={settings.themeMode}
            onChange={(themeMode) => update({ themeMode })}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
              { value: 'system', label: 'System' },
            ]}
          />
        </Row>
        <Row label="Accent color">
          <div className="flex items-center gap-1.5">
            {ACCENTS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Accent ${color}`}
                onClick={() => update({ accent: color })}
                className={cn(
                  'h-6 w-6 rounded-full ring-2 ring-offset-2 ring-offset-transparent transition',
                  settings.accent === color ? 'ring-fg' : 'ring-transparent hover:scale-110',
                )}
                style={{ background: color }}
              />
            ))}
            <label
              className="relative h-6 w-6 cursor-pointer overflow-hidden rounded-full ring-1 ring-line-strong"
              title="Custom color"
              style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
            >
              <input
                type="color"
                value={settings.accent}
                onChange={(e) => update({ accent: e.target.value })}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
          </div>
        </Row>
        <Row label="Window transparency" hint={`${settings.transparency}%`}>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.transparency}
            onChange={(e) => update({ transparency: Number(e.target.value) })}
            className="w-44 accent-[var(--fx-accent)]"
          />
        </Row>
        <Row label="Interface density" hint="Scales text and controls across FoxOS">
          <Segmented<Density>
            value={settings.density}
            onChange={(density) => update({ density })}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'comfortable', label: 'Comfortable' },
              { value: 'spacious', label: 'Spacious' },
            ]}
          />
        </Row>
        <Row label="Reduce motion" hint="Turns off window and menu animations">
          <Switch
            label="Reduce motion"
            checked={settings.reduceMotion}
            onChange={(reduceMotion) => update({ reduceMotion })}
          />
        </Row>
      </Group>

      <Group title="Taskbar">
        <Row label="Style">
          <Segmented
            value={settings.taskbarStyle}
            onChange={(taskbarStyle) => update({ taskbarStyle })}
            options={[
              { value: 'floating', label: 'Floating' },
              { value: 'docked', label: 'Docked' },
            ]}
          />
        </Row>
        <Row label="App alignment">
          <Segmented
            value={settings.taskbarAlign}
            onChange={(taskbarAlign) => update({ taskbarAlign })}
            options={[
              { value: 'center', label: 'Center' },
              { value: 'start', label: 'Left' },
            ]}
          />
        </Row>
      </Group>
    </>
  )
}
