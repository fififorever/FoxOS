import { extname } from './path'
import type { FileCategory } from './types'

const MIME_BY_EXT: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  log: 'text/plain',
  json: 'application/json',
  js: 'text/javascript',
  ts: 'text/typescript',
  css: 'text/css',
  html: 'text/html',
  csv: 'text/csv',
  xml: 'text/xml',
  yml: 'text/yaml',
  yaml: 'text/yaml',
  sh: 'text/x-shellscript',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
}

export function mimeFromName(name: string): string {
  return MIME_BY_EXT[extname(name)] ?? 'application/octet-stream'
}

export function categoryOf(mime: string): FileCategory {
  if (mime.startsWith('text/') || mime === 'application/json') return 'text'
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('audio/')) return 'audio'
  return 'other'
}

export function isTextMime(mime: string): boolean {
  return categoryOf(mime) === 'text'
}
