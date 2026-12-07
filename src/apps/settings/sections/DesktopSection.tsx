import { LayoutGrid } from 'lucide-react'
import { useIconPositions } from '@/os/desktop/iconPositions'
import { useSettings, type IconSize } from '@/os/settings/store'
import { DESKTOP_SHORTCUTS } from '@/os/desktop/shortcuts'
import { Button, Segmented, Switch } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

export function DesktopSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)

  const toggleShortcut = (key: string, on: boolean) =>
    update({
      desktopShortcuts: on ? [...settings.desktopShortcuts, key] : settings.desktopShortcuts.filter((k) => k !== key),
    })

  return (
    <>
      <Group title="Icons">
        <Row label="Show desktop icons">
          <Switch
            label="Show desktop icons"
            checked={settings.showDesktopIcons}
            onChange={(showDesktopIcons) => update({ showDesktopIcons })}
          />
        </Row>
        <Row label="Icon size">
          <Segmented<IconSize>
            value={settings.iconSize}
            onChange={(iconSize) => update({ iconSize })}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
            ]}
          />
        </Row>
        <Row label="Snap icons to grid" hint="Dropped icons align to an invisible grid">
          <Switch
            label="Snap to grid"
            checked={settings.snapToGrid}
            onChange={(snapToGrid) => update({ snapToGrid })}
          />
        </Row>
        <Row label="Arrange icons" hint="Forget custom positions and line icons up again">
          <Button onClick={() => useIconPositions.getState().reset()}>
            <LayoutGrid size={14} /> Arrange now
          </Button>
        </Row>
      </Group>

      <Group title="Behavior">
        <Row label="Open items with a single click" hint="Applies to the desktop and Files">
          <Switch
            label="Single click to open"
            checked={settings.openOnSingleClick}
            onChange={(openOnSingleClick) => update({ openOnSingleClick })}
          />
        </Row>
      </Group>

      <Group
        title="Shortcuts on the desktop"
        description="Files and folders inside ~/Desktop always appear on the desktop."
      >
        {DESKTOP_SHORTCUTS.map((shortcut) => (
          <Row key={shortcut.key} label={shortcut.label}>
            <Switch
              label={shortcut.label}
              checked={settings.desktopShortcuts.includes(shortcut.key)}
              onChange={(on) => toggleShortcut(shortcut.key, on)}
            />
          </Row>
        ))}
      </Group>
    </>
  )
}
