export const HOME = '/'

/** Resolves a path (absolute, relative, or ~-prefixed) to a normalized absolute path. */
export function resolvePath(input: string, cwd = HOME): string {
  let raw = input.trim()
  if (raw === '~' || raw.startsWith('~/')) raw = HOME + raw.slice(1)
  const base = raw.startsWith('/') ? [] : splitPath(cwd)
  const parts = [...base]
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return '/' + parts.join('/')
}

export function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean)
}

export function joinPath(dir: string, name: string): string {
  return dir === '/' ? `/${name}` : `${dir}/${name}`
}

export function dirname(path: string): string {
  const parts = splitPath(path)
  parts.pop()
  return '/' + parts.join('/')
}

export function basename(path: string): string {
  return splitPath(path).pop() ?? ''
}

export function extname(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/** Display form used by the terminal prompt and window titles. */
export function displayPath(path: string): string {
  return path === HOME ? '~' : `~${path}`
}

export function isInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(ancestor === '/' ? '/' : ancestor + '/')
}
