import { uid } from '@/lib/id'
import type { FsNode } from './types'

const WELCOME = `Welcome to FoxOS
================

This is your personal desktop. Everything here lives in the FoxOS virtual
filesystem and is saved automatically.

A few things to try:

  Ctrl + Space        Open the launcher
  Ctrl + K            Search apps, files, notes and settings
  Ctrl + Alt + T      Open a terminal
  Right-click         Context menus work almost everywhere
  Drag to an edge     Snap a window to half the screen

Settings > Data lets you export everything to a single archive file.
`

const TODO = `- [ ] Pick a wallpaper in Settings > Appearance
- [ ] Try "help" in the Terminal
- [ ] Drag a file from your computer onto the desktop
`

const FOX_ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
<rect width="640" height="400" fill="#12141b"/>
<g fill="none" stroke="#ff7a3d" stroke-width="3" stroke-linejoin="round">
<path d="M220 110 L270 200 L320 170 L370 200 L420 110 L400 230 L320 300 L240 230 Z"/>
<path d="M270 200 L320 250 L370 200"/>
</g>
<circle cx="292" cy="215" r="5" fill="#ff7a3d"/><circle cx="348" cy="215" r="5" fill="#ff7a3d"/>
<text x="320" y="355" fill="#8b90a0" font-family="sans-serif" font-size="18" text-anchor="middle">FoxOS</text>
</svg>`

/** The filesystem a fresh FoxOS install starts with. */
export function buildSeed(): FsNode[] {
  const now = Date.now()
  const nodes: FsNode[] = [
    {
      id: 'root',
      parentId: null,
      name: '',
      kind: 'dir',
      mime: 'inode/directory',
      size: 0,
      created: now,
      modified: now,
    },
  ]
  const dir = (name: string, parentId = 'root') => {
    const node: FsNode = {
      id: uid(),
      parentId,
      name,
      kind: 'dir',
      mime: 'inode/directory',
      size: 0,
      created: now,
      modified: now,
    }
    nodes.push(node)
    return node.id
  }
  const file = (parentId: string, name: string, mime: string, content: string) => {
    const size = new TextEncoder().encode(content).length
    nodes.push({ id: uid(), parentId, name, kind: 'file', mime, size, content, created: now, modified: now })
  }

  const desktop = dir('Desktop')
  const documents = dir('Documents')
  dir('Downloads')
  const pictures = dir('Pictures')
  dir('Music')
  dir('Trash')

  file(desktop, 'Welcome.txt', 'text/plain', WELCOME)
  file(documents, 'Todo.md', 'text/markdown', TODO)
  file(pictures, 'fox-mark.svg', 'image/svg+xml', `data:image/svg+xml;base64,${btoa(FOX_ART)}`)
  return nodes
}
