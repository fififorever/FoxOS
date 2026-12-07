import { createDecipheriv, createHash } from 'node:crypto'
import { parseEnv } from 'node:util'

/** Preserve overridden assignments for diagnosis; parseEnv normally retains only the last one. */
export function secretDefinitions(text: string): { line: number; raw: string }[] {
  let prefix = '__FOXOS_DIAGNOSTIC_KEY_'
  while (text.includes(prefix)) prefix += '_'
  const matches = [...text.matchAll(/^[\t ]*(?:export[\t ]+)?WIDGET_SECRET_KEY[\t ]*=/gm)]
  let renamed = text
  for (let i = matches.length - 1; i >= 0; i--) {
    const match = matches[i]
    renamed =
      renamed.slice(0, match.index) +
      match[0].replace('WIDGET_SECRET_KEY', prefix + i) +
      renamed.slice(match.index! + match[0].length)
  }
  const parsed = parseEnv(renamed)
  // Text resembling an assignment inside a quoted multiline value is not a definition.
  return matches.flatMap((match, i) => {
    const raw = parsed[prefix + i]
    return typeof raw === 'string' ? [{ line: text.slice(0, match.index).split('\n').length, raw }] : []
  })
}

export function inspectKey(raw: string | undefined) {
  if (raw === undefined) return { state: 'missing', fingerprint: null }
  if (!raw) return { state: 'empty', fingerprint: null }
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32) return { state: 'invalid', fingerprint: null }
  return { state: 'valid', fingerprint: createHash('sha256').update(key).digest('hex').slice(0, 16) }
}

/** Authenticate samples in memory only. Never return plaintext or modify the stored envelope. */
export function inspectSealed(rawKey: string, sealed: string): 'authenticated' | 'malformed' | 'not-authenticated' {
  const parts = sealed.split('.')
  if (
    parts.length !== 4 ||
    parts[0] !== 'v1' ||
    parts.slice(1).some((p) => !p || !/^[\w-]+$/.test(p)) ||
    Buffer.from(parts[1], 'base64url').length !== 12 ||
    Buffer.from(parts[2], 'base64url').length !== 16
  )
    return 'malformed'
  try {
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(rawKey, 'base64'), Buffer.from(parts[1], 'base64url'))
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'))
    const plain = Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()])
    const value: unknown = JSON.parse(plain.toString('utf8'))
    return value && typeof value === 'object' && !Array.isArray(value) ? 'authenticated' : 'malformed'
  } catch {
    return 'not-authenticated'
  }
}
