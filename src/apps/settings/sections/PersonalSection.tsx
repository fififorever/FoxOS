import { useSettings, type Settings } from '@/os/settings/store'
import { launchApp } from '@/os/launch'
import { Button, Switch } from '@/shell/ui/controls'
import { Group, Row } from '../layout'

type BooleanKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]

const NOTIFICATIONS: { key: BooleanKey; label: string; hint: string }[] = [
  { key: 'notifyCapsules', label: 'Future letters', hint: 'When a letter is ready to open' },
  { key: 'notifyOnThisDay', label: 'On this day', hint: "At most once a day, when a memory shares today's date" },
  { key: 'notifyIdeaInbox', label: 'Idea inbox', hint: 'Every few days, when 3 or more ideas are waiting' },
  { key: 'notifyWeeklyRecap', label: 'Weekly recap', hint: 'Sunday or Monday morning' },
  {
    key: 'notifyQuietProjects',
    label: 'Quiet projects',
    hint: 'At most weekly, when an active project has had no activity for 3 weeks',
  },
]

export function PersonalSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)

  return (
    <>
      <Group
        title="Fox companion"
        description="A small fox that lives on your desktop. It speaks rarely and never keeps score."
      >
        <Row label="Enable the Fox companion" hint="Greetings and the gentle notifications below">
          <Switch
            label="Enable the Fox companion"
            checked={settings.companionEnabled}
            onChange={(companionEnabled) => update({ companionEnabled })}
          />
        </Row>
        <Row label="Fox on the desktop" hint="Fox is a desktop widget now. Add or remove it in the Widgets app.">
          <Button onClick={() => launchApp('widgets', { section: 'desktop' })}>Manage widgets</Button>
        </Row>
      </Group>

      <Group
        title="Personal notifications"
        description="Fox sends at most one of these at a time. Do Not Disturb keeps them in the notification center."
      >
        {NOTIFICATIONS.map((n) => (
          <Row key={n.key} label={n.label} hint={n.hint}>
            <Switch label={n.label} checked={settings[n.key]} onChange={(on) => update({ [n.key]: on })} />
          </Row>
        ))}
      </Group>
    </>
  )
}
