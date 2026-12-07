/** What the FoxOS server can deliver, shown in Settings > Reminders. */
export type CareServerStatus = {
  worker: boolean
  discordDm: boolean
}

export type CareTestResult = { channel: 'DISCORD'; ok: boolean; error?: string }
