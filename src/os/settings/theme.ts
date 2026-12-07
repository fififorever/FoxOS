import { useEffect, useState } from 'react'
import { useSettings, type Density, type Settings } from './store'

const DENSITY_FONT_SIZE: Record<Density, string> = { compact: '14px', comfortable: '16px', spacious: '18px' }

function prefersDark() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/** Black or white text, whichever reads better on the accent color. */
function readableOn(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  const linear = (channel: number) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  const darkLuminance = 0.2126 * linear(17) + 0.7152 * linear(19) + 0.0722 * linear(23)
  const darkContrast = (luminance + 0.05) / (darkLuminance + 0.05)
  const whiteContrast = 1.05 / (luminance + 0.05)
  return darkContrast >= whiteContrast ? '#111317' : '#ffffff'
}

function applyTheme(settings: Settings, systemDark: boolean) {
  const root = document.documentElement
  const dark = settings.themeMode === 'dark' || (settings.themeMode === 'system' && systemDark)
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.motion = settings.reduceMotion ? 'reduced' : 'full'
  root.style.setProperty('--fx-accent', settings.accent)
  root.style.setProperty('--fx-accent-fg', readableOn(settings.accent))
  // Glass: transparency 0 => opaque, 100 => most see-through.
  const t = settings.transparency / 100
  root.style.setProperty('--fx-glass', String(1 - t * 0.16))
  root.style.setProperty('--fx-blur', `${Math.round(t * 28)}px`)
  root.style.fontSize = DENSITY_FONT_SIZE[settings.density]
}

/** Keeps the document theme in sync with settings and the OS color-scheme preference. */
export function useThemeManager() {
  const settings = useSettings((s) => s.settings)
  const [systemDark, setSystemDark] = useState(prefersDark)

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = () => setSystemDark(query.matches)
    query.addEventListener('change', listener)
    return () => query.removeEventListener('change', listener)
  }, [])

  useEffect(() => applyTheme(settings, systemDark), [settings, systemDark])
}
