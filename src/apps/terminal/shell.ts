import { changePasswordInteractive } from '@/os/accountActions'
import { getApp, listApps } from '@/os/apps/registry'
import { signOut, useAccount } from '@/os/auth'
import { fs } from '@/os/fs/service'
import { displayPath, resolvePath } from '@/os/fs/path'
import { FsError } from '@/os/fs/types'
import { launchApp, openPath } from '@/os/launch'
import { notify } from '@/os/notifications/store'
import { useNotes } from '@/os/notes/store'
import { SETTINGS_SECTIONS } from '@/os/settings/sections'
import { getSettings } from '@/os/settings/store'
import { storage } from '@/os/storage'
import { FOXOS_CODENAME, FOXOS_VERSION, SESSION_START } from '@/os/system'
import { useWindows } from '@/os/windows/store'
import { formatBytes, formatDuration } from '@/lib/format'

export type Tone = 'error' | 'muted' | 'accent' | 'dir' | 'success'
export type Segment = { text: string; tone?: Tone }
export type Line = Segment[]

export type ShellContext = {
  cwd: string
  history: string[]
  windowId: string
}

export type CommandResult = { lines: Line[]; clear?: boolean; exit?: boolean }

type Command = {
  summary: string
  usage?: string
  run: (args: string[], ctx: ShellContext, out: Output) => Promise<void> | void
}

class Output {
  lines: Line[] = []
  clear = false
  exit = false
  print(text = '', tone?: Tone) {
    for (const part of text.split('\n')) this.lines.push([{ text: part, tone }])
  }
  segments(...segments: Segment[]) {
    this.lines.push(segments)
  }
  error(text: string) {
    this.print(text, 'error')
  }
}

class UsageError extends Error {}

/** Splits a command line into words, honouring single and double quotes. */
export function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let started = false
  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null
      else current += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      started = true
    } else if (/\s/.test(ch)) {
      if (started || current) tokens.push(current)
      current = ''
      started = false
    } else {
      current += ch
      started = true
    }
  }
  if (started || current) tokens.push(current)
  return tokens
}

function parseFlags(args: string[], allowed: string): { flags: Set<string>; rest: string[] } {
  const flags = new Set<string>()
  const rest: string[] = []
  for (const arg of args) {
    if (arg.startsWith('-') && arg.length > 1 && !/^-\d/.test(arg)) {
      for (const flag of arg.slice(1)) {
        if (!allowed.includes(flag)) throw new UsageError(`invalid option -- '${flag}'`)
        flags.add(flag)
      }
    } else rest.push(arg)
  }
  return { flags, rest }
}

function need(args: string[], count: number, usage: string) {
  if (args.length < count) throw new UsageError(`missing operand\nusage: ${usage}`)
}

const pad = (text: string, width: number) => text.padEnd(width)

const COMMANDS: Record<string, Command> = {
  help: {
    summary: 'List available commands',
    run: (_args, _ctx, out) => {
      out.print('FoxOS shell. Commands operate on the FoxOS virtual filesystem.', 'muted')
      out.print()
      for (const [name, cmd] of Object.entries(COMMANDS).sort(([a], [b]) => a.localeCompare(b))) {
        out.segments({ text: pad(name, 10), tone: 'accent' }, { text: cmd.summary })
      }
      out.print()
      out.print('Tab completes commands and paths. ↑/↓ browse history. Ctrl+L clears.', 'muted')
    },
  },
  clear: { summary: 'Clear the screen', run: (_a, _c, out) => void (out.clear = true) },
  pwd: { summary: 'Print the working directory', run: (_a, ctx, out) => out.print(ctx.cwd) },
  ls: {
    summary: 'List directory contents',
    usage: 'ls [-l] [path...]',
    run: (args, ctx, out) => {
      const { flags, rest } = parseFlags(args, 'la')
      const targets = rest.length ? rest : ['.']
      for (const target of targets) {
        const path = resolvePath(target, ctx.cwd)
        const entry = fs.stat(path)
        if (!entry) throw new FsError('ENOENT', `ls: cannot access '${target}': No such file or directory`)
        const entries = entry.kind === 'dir' ? fs.listSync(path).sort((a, b) => a.name.localeCompare(b.name)) : [entry]
        if (targets.length > 1) out.print(`${target}:`, 'muted')
        if (flags.has('l')) {
          out.print(`total ${entries.length}`, 'muted')
          for (const e of entries) {
            const date = new Date(e.modified).toLocaleString(undefined, {
              month: 'short',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })
            out.segments(
              {
                text: `${e.kind === 'dir' ? 'd' : '-'}rw-r--r--  fox  ${String(e.kind === 'dir' ? fs.listSync(e.path).length : e.size).padStart(8)}  ${date}  `,
                tone: 'muted',
              },
              { text: e.name, tone: e.kind === 'dir' ? 'dir' : undefined },
            )
          }
        } else if (entries.length) {
          const segments: Segment[] = []
          entries.forEach((e, i) => {
            const name = /\s/.test(e.name) ? `'${e.name}'` : e.name
            segments.push({ text: name, tone: e.kind === 'dir' ? 'dir' : undefined })
            if (i < entries.length - 1) segments.push({ text: '  ' })
          })
          out.segments(...segments)
        }
      }
    },
  },
  cd: {
    summary: 'Change directory',
    usage: 'cd [path]',
    run: (args, ctx) => {
      const path = resolvePath(args[0] ?? '~', ctx.cwd)
      const entry = fs.stat(path)
      if (!entry) throw new FsError('ENOENT', `cd: ${args[0]}: No such file or directory`)
      if (entry.kind !== 'dir') throw new FsError('ENOTDIR', `cd: ${args[0]}: Not a directory`)
      ctx.cwd = path
    },
  },
  mkdir: {
    summary: 'Create directories',
    usage: 'mkdir [-p] dir...',
    run: async (args, ctx) => {
      const { flags, rest } = parseFlags(args, 'p')
      need(rest, 1, 'mkdir [-p] dir...')
      for (const dir of rest) await fs.mkdir(resolvePath(dir, ctx.cwd), { recursive: flags.has('p') })
    },
  },
  touch: {
    summary: 'Create empty files',
    usage: 'touch file...',
    run: async (args, ctx) => {
      need(args, 1, 'touch file...')
      for (const file of args) {
        const path = resolvePath(file, ctx.cwd)
        await fs.write(path, fs.exists(path) ? fs.readSync(path) : '')
      }
    },
  },
  cat: {
    summary: 'Print file contents',
    usage: 'cat file...',
    run: (args, ctx, out) => {
      need(args, 1, 'cat file...')
      for (const file of args) {
        const path = resolvePath(file, ctx.cwd)
        const entry = fs.stat(path)
        if (!entry) throw new FsError('ENOENT', `cat: ${file}: No such file or directory`)
        if (entry.kind === 'dir') throw new FsError('EISDIR', `cat: ${file}: Is a directory`)
        const content = fs.readSync(path)
        out.print(
          content.startsWith('data:')
            ? `[binary ${entry.mime}, ${formatBytes(entry.size)}]`
            : content.replace(/\n$/, ''),
          content.startsWith('data:') ? 'muted' : undefined,
        )
      }
    },
  },
  rm: {
    summary: 'Remove files or directories (permanently)',
    usage: 'rm [-r] [-f] path...',
    run: async (args, ctx) => {
      const { flags, rest } = parseFlags(args, 'rfR')
      need(rest, 1, 'rm [-r] [-f] path...')
      for (const target of rest) {
        const path = resolvePath(target, ctx.cwd)
        const entry = fs.stat(path)
        if (!entry) {
          if (flags.has('f')) continue
          throw new FsError('ENOENT', `rm: cannot remove '${target}': No such file or directory`)
        }
        if (entry.kind === 'dir' && !flags.has('r') && !flags.has('R'))
          throw new FsError('EISDIR', `rm: cannot remove '${target}': Is a directory (use -r)`)
        await fs.delete(path)
      }
    },
  },
  trash: {
    summary: 'Move files to the Trash',
    usage: 'trash path...',
    run: async (args, ctx) => {
      need(args, 1, 'trash path...')
      for (const target of args) await fs.trash(resolvePath(target, ctx.cwd))
    },
  },
  mv: {
    summary: 'Move or rename',
    usage: 'mv source... dest',
    run: async (args, ctx) => {
      need(args, 2, 'mv source... dest')
      const dest = resolvePath(args[args.length - 1], ctx.cwd)
      for (const source of args.slice(0, -1)) await fs.move(resolvePath(source, ctx.cwd), dest)
    },
  },
  cp: {
    summary: 'Copy files or directories',
    usage: 'cp [-r] source... dest',
    run: async (args, ctx) => {
      const { flags, rest } = parseFlags(args, 'rR')
      need(rest, 2, 'cp [-r] source... dest')
      const dest = resolvePath(rest[rest.length - 1], ctx.cwd)
      for (const source of rest.slice(0, -1)) {
        const path = resolvePath(source, ctx.cwd)
        if (fs.stat(path)?.kind === 'dir' && !flags.has('r') && !flags.has('R'))
          throw new FsError('EISDIR', `cp: -r not specified; omitting directory '${source}'`)
        await fs.copy(path, dest)
      }
    },
  },
  echo: { summary: 'Print text (supports > and >> redirection)', run: (args, _c, out) => out.print(args.join(' ')) },
  date: { summary: 'Print the date and time', run: (_a, _c, out) => out.print(new Date().toString()) },
  whoami: { summary: 'Print the user name', run: (_a, _c, out) => out.print(getSettings().userName) },
  hostname: { summary: 'Print the host name', run: (_a, _c, out) => out.print('desktop') },
  uname: {
    summary: 'Print system information',
    run: (args, _c, out) =>
      out.print(
        args.includes('-a')
          ? `FoxOS desktop ${FOXOS_VERSION} ${FOXOS_CODENAME} ${navigator.platform || 'web'} browser`
          : 'FoxOS',
      ),
  },
  uptime: {
    summary: 'Time since FoxOS booted',
    run: (_a, _c, out) => out.print(`up ${formatDuration(Date.now() - SESSION_START)}`),
  },
  open: {
    summary: 'Open a file, folder or app',
    usage: 'open <path|app>',
    run: (args, ctx, out) => {
      need(args, 1, 'open <path|app>')
      for (const target of args) {
        const path = resolvePath(target, ctx.cwd)
        if (fs.exists(path)) openPath(path)
        else {
          const app =
            getApp(target.toLowerCase()) ?? listApps().find((a) => a.name.toLowerCase() === target.toLowerCase())
          if (!app) throw new FsError('ENOENT', `open: ${target}: no such file or app`)
          launchApp(app.id)
          out.print(`Launched ${app.name}`, 'muted')
        }
      }
    },
  },
  edit: {
    summary: 'Open a file in the Text Editor',
    usage: 'edit file',
    run: async (args, ctx) => {
      need(args, 1, 'edit file')
      const path = resolvePath(args[0], ctx.cwd)
      if (!fs.exists(path)) await fs.write(path, '')
      launchApp('editor', { path })
    },
  },
  settings: {
    summary: 'Open Settings (optionally at a section)',
    usage: `settings [${SETTINGS_SECTIONS.map((s) => s.id).join('|')}]`,
    run: (args) => {
      const section = args[0]
      if (section && !SETTINGS_SECTIONS.some((s) => s.id === section))
        throw new UsageError(`unknown section '${section}'`)
      launchApp('settings', section ? { section } : {})
    },
  },
  apps: {
    summary: 'List installed applications',
    run: (_a, _c, out) => {
      for (const app of listApps())
        out.segments(
          { text: pad(app.id, 12), tone: 'accent' },
          { text: pad(app.name, 16) },
          { text: app.description, tone: 'muted' },
        )
    },
  },
  ps: {
    summary: 'List open windows',
    run: (_a, _c, out) => {
      const { windows, focusedId } = useWindows.getState()
      out.print(`${pad('PID', 6)}${pad('APP', 12)}${pad('STATE', 12)}TITLE`, 'muted')
      windows.forEach((w, i) => {
        const state = w.minimized ? 'minimized' : w.id === focusedId ? 'focused' : w.mode
        out.print(`${pad(String(i + 1), 6)}${pad(w.appId, 12)}${pad(state, 12)}${w.title}`)
      })
    },
  },
  kill: {
    summary: 'Close a window by PID (from ps) or all windows of an app',
    usage: 'kill <pid|app>',
    run: (args, ctx, out) => {
      need(args, 1, 'kill <pid|app>')
      const { windows, close } = useWindows.getState()
      const pid = Number(args[0])
      const targets = Number.isInteger(pid)
        ? [windows[pid - 1]].filter(Boolean)
        : windows.filter((w) => w.appId === args[0])
      if (targets.length === 0) throw new UsageError(`kill: (${args[0]}) - No such process`)
      for (const w of targets) {
        if (w.id === ctx.windowId) out.exit = true
        else close(w.id)
      }
    },
  },
  notify: {
    summary: 'Send a desktop notification',
    usage: 'notify <title> [message]',
    run: (args) => {
      need(args, 1, 'notify <title> [message]')
      notify({ title: args[0], message: args.slice(1).join(' ') || undefined, icon: 'terminal' })
    },
  },
  note: {
    summary: 'Create a note from the command line',
    usage: 'note <title> [text]',
    run: (args, _c, out) => {
      need(args, 1, 'note <title> [text]')
      useNotes.getState().create({ title: args[0], content: args.slice(1).join(' ') })
      out.print(`Created note "${args[0]}"`, 'success')
    },
  },
  history: {
    summary: 'Show command history',
    run: (_a, ctx, out) =>
      ctx.history.forEach((cmd, i) =>
        out.segments({ text: String(i + 1).padStart(4) + '  ', tone: 'muted' }, { text: cmd }),
      ),
  },
  tree: {
    summary: 'Show a directory tree',
    usage: 'tree [path]',
    run: (args, ctx, out) => {
      const root = resolvePath(args[0] ?? '.', ctx.cwd)
      if (fs.stat(root)?.kind !== 'dir') throw new FsError('ENOTDIR', `tree: ${args[0]}: Not a directory`)
      let dirs = 0
      let files = 0
      out.print(displayPath(root), 'dir')
      const walk = (dir: string, prefix: string) => {
        const entries = fs.listSync(dir).sort((a, b) => a.name.localeCompare(b.name))
        entries.forEach((e, i) => {
          const last = i === entries.length - 1
          out.segments(
            { text: prefix + (last ? '└── ' : '├── '), tone: 'muted' },
            { text: e.name, tone: e.kind === 'dir' ? 'dir' : undefined },
          )
          if (e.kind === 'dir') {
            dirs++
            walk(e.path, prefix + (last ? '    ' : '│   '))
          } else files++
        })
      }
      walk(root, '')
      out.print(`\n${dirs} directories, ${files} files`, 'muted')
    },
  },
  find: {
    summary: 'Find files by name',
    usage: 'find <text>',
    run: (args, ctx, out) => {
      need(args, 1, 'find <text>')
      const results = fs
        .search(args.join(' '), 200)
        .filter((e) => e.path.startsWith(ctx.cwd === '/' ? '/' : ctx.cwd + '/'))
      for (const e of results) out.print(e.path, e.kind === 'dir' ? 'dir' : undefined)
      if (results.length === 0) out.print('No matches', 'muted')
    },
  },
  grep: {
    summary: 'Search for text inside files',
    usage: 'grep <pattern> file...',
    run: (args, ctx, out) => {
      need(args, 2, 'grep <pattern> file...')
      const [pattern, ...files] = args
      const q = pattern.toLowerCase()
      for (const file of files) {
        const path = resolvePath(file, ctx.cwd)
        if (fs.stat(path)?.kind !== 'file') throw new FsError('ENOENT', `grep: ${file}: No such file`)
        fs.readSync(path)
          .split('\n')
          .forEach((line, i) => {
            if (line.toLowerCase().includes(q))
              out.segments({ text: `${files.length > 1 ? file + ':' : ''}${i + 1}: `, tone: 'muted' }, { text: line })
          })
      }
    },
  },
  wc: {
    summary: 'Count lines, words and bytes',
    usage: 'wc file',
    run: (args, ctx, out) => {
      need(args, 1, 'wc file')
      const path = resolvePath(args[0], ctx.cwd)
      const text = fs.readSync(path)
      out.print(
        `${text.split('\n').length}  ${text.split(/\s+/).filter(Boolean).length}  ${fs.stat(path)!.size}  ${args[0]}`,
      )
    },
  },
  df: {
    summary: 'Show storage usage',
    run: async (_a, _c, out) => {
      const usage = await storage().usage()
      const stats = fs.stats()
      out.print(`Backend     ${storage().description}`)
      out.print(`Files       ${stats.files} files, ${stats.dirs} folders, ${formatBytes(stats.bytes)}`)
      out.print(
        `Used        ${formatBytes(usage.usedBytes)}${usage.quotaBytes ? ` of ${formatBytes(usage.quotaBytes)}` : ''}`,
      )
    },
  },
  fetch: {
    summary: 'Show system info with style',
    run: (_a, _c, out) => {
      const stats = fs.stats()
      const art = ['  /\\     /\\  ', ' /  \\___/  \\ ', ' \\  o   o  / ', '  \\   v   /  ', '   \\_____/   ']
      const info: Segment[][] = [
        [{ text: `${getSettings().userName}@desktop`, tone: 'accent' }],
        [{ text: '─'.repeat(18), tone: 'muted' }],
        [{ text: 'OS      ', tone: 'accent' }, { text: `FoxOS ${FOXOS_VERSION} "${FOXOS_CODENAME}"` }],
        [{ text: 'Uptime  ', tone: 'accent' }, { text: formatDuration(Date.now() - SESSION_START) }],
        [{ text: 'Storage ', tone: 'accent' }, { text: storage().backend === 'mariadb' ? 'MariaDB' : 'IndexedDB' }],
        [{ text: 'Files   ', tone: 'accent' }, { text: `${stats.files} (${formatBytes(stats.bytes)})` }],
        [{ text: 'Windows ', tone: 'accent' }, { text: String(useWindows.getState().windows.length) }],
      ]
      for (let i = 0; i < Math.max(art.length, info.length); i++) {
        out.segments({ text: (art[i] ?? '').padEnd(16), tone: 'accent' }, ...(info[i] ?? []))
      }
    },
  },
  logout: {
    summary: 'Sign out of FoxOS',
    run: async (_a, _c, out) => {
      if (!useAccount.getState().user) throw new UsageError('not signed in (FoxOS is running in local mode)')
      out.print('Signing out...', 'muted')
      await signOut()
    },
  },
  passwd: {
    summary: 'Change your account password',
    run: async () => {
      if (!useAccount.getState().user) throw new UsageError('no account (FoxOS is running in local mode)')
      await changePasswordInteractive()
    },
  },
  exit: { summary: 'Close this terminal', run: (_a, _c, out) => void (out.exit = true) },
}

export const COMMAND_NAMES = Object.keys(COMMANDS)

/** Splits off a trailing "> file" or ">> file" redirection. */
function parseRedirect(tokens: string[]): { tokens: string[]; target?: string; append?: boolean } {
  const index = tokens.findIndex((t) => t === '>' || t === '>>')
  if (index === -1) return { tokens }
  if (!tokens[index + 1]) throw new UsageError("syntax error near unexpected token `newline'")
  return { tokens: tokens.slice(0, index), target: tokens[index + 1], append: tokens[index] === '>>' }
}

export async function execute(input: string, ctx: ShellContext): Promise<CommandResult> {
  const out = new Output()
  try {
    const { tokens, target, append } = parseRedirect(tokenize(input))
    const [name, ...args] = tokens
    if (!name) return { lines: [] }
    const command = COMMANDS[name]
    if (!command) {
      out.error(`${name}: command not found. Type "help" for a list of commands.`)
      return { lines: out.lines }
    }
    await command.run(args, ctx, out)
    if (target) {
      const path = resolvePath(target, ctx.cwd)
      const text = out.lines.map((line) => line.map((s) => s.text).join('')).join('\n') + '\n'
      const existing = append && fs.exists(path) ? fs.readSync(path) : ''
      await fs.write(path, existing + text)
      out.lines = []
    }
  } catch (error) {
    if (error instanceof UsageError) out.error(`${input.trim().split(/\s+/)[0]}: ${error.message}`)
    else if (error instanceof FsError) out.error(error.message)
    else out.error(String(error))
  }
  return { lines: out.lines, clear: out.clear, exit: out.exit }
}

/** Tab completion for the current input. Returns the completed input and any alternatives. */
export function complete(input: string, cwd: string): { value: string; options: string[] } {
  const tokens = tokenize(input)
  const endsWithSpace = /\s$/.test(input)
  if (tokens.length <= 1 && !endsWithSpace) {
    const prefix = tokens[0] ?? ''
    const matches = COMMAND_NAMES.filter((c) => c.startsWith(prefix))
    if (matches.length === 1) return { value: matches[0] + ' ', options: [] }
    return { value: input, options: matches }
  }
  const partial = endsWithSpace ? '' : tokens[tokens.length - 1]
  const dirPart = partial.includes('/') ? partial.slice(0, partial.lastIndexOf('/') + 1) : ''
  const namePart = partial.slice(dirPart.length)
  const dir = resolvePath(dirPart || '.', cwd)
  if (fs.stat(dir)?.kind !== 'dir') return { value: input, options: [] }
  const matches = fs.listSync(dir).filter((e) => e.name.toLowerCase().startsWith(namePart.toLowerCase()))
  const base = input.slice(0, input.length - partial.length)
  const quote = (s: string) => (/\s/.test(s) ? `"${s}"` : s)
  if (matches.length === 1) {
    const m = matches[0]
    const completed = dirPart + m.name + (m.kind === 'dir' ? '/' : '')
    return { value: base + quote(completed) + (m.kind === 'dir' ? '' : ' '), options: [] }
  }
  // Extend to the longest common prefix.
  let common = matches[0]?.name ?? namePart
  for (const m of matches) while (!m.name.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1)
  const value = common.length > namePart.length ? base + dirPart + common : input
  return { value, options: matches.map((m) => m.name + (m.kind === 'dir' ? '/' : '')) }
}
