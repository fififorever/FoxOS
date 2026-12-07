import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/**
 * Per-user secrets (widget integration tokens, the AniList token) are sealed with AES-256-GCM
 * under WIDGET_SECRET_KEY (32 bytes, base64). The name predates the Anime app and is kept so
 * existing .env files keep working. WIDGET_SECRET_KEY_PREVIOUS optionally unlocks
 * older records; new records always use WIDGET_SECRET_KEY.
 * Format: v1.<iv>.<tag>.<ciphertext>, each part base64url.
 */
function loadKey(): { key: Buffer | null; previous?: Buffer; error?: string } {
  const raw = process.env.WIDGET_SECRET_KEY ?? ''
  if (!raw)
    return {
      key: null,
      error: 'Storing tokens needs WIDGET_SECRET_KEY in the server .env. Generate one with: openssl rand -base64 32',
    }
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32)
    return { key: null, error: 'WIDGET_SECRET_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32).' }
  const previousRaw = process.env.WIDGET_SECRET_KEY_PREVIOUS
  const previous = previousRaw ? Buffer.from(previousRaw, 'base64') : undefined
  if (previous && previous.length !== 32)
    return {
      key: null,
      error:
        'WIDGET_SECRET_KEY_PREVIOUS must be 32 bytes, base64 encoded. Preserve the original key; do not generate a replacement for it.',
    }
  return { key, previous }
}

const loaded = loadKey()
export const secretsConfigured = () => loaded.key !== null
export const secretsError = () => loaded.error
/** Safe to compare between processes; never expose the encryption key itself. */
export const secretKeyFingerprint = () =>
  loaded.key ? createHash('sha256').update(loaded.key).digest('hex').slice(0, 16) : null

export class SecretDecryptionError extends Error {
  readonly status = 409
  constructor() {
    super(
      "Stored credentials could not be authenticated with this process's configured encryption keys. Check the API and backup worker key configuration before changing credentials. Run npm run secrets:check on the server for a read-only diagnosis.",
    )
    this.name = 'SecretDecryptionError'
  }
}

export function seal(secrets: Record<string, string>): string {
  if (!loaded.key) throw new Error(loaded.error)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', loaded.key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(
    '.',
  )
}

export function open(sealed: string): Record<string, string> {
  if (!loaded.key) throw new Error(loaded.error)
  if (!sealed) return {}
  try {
    const [version, iv, tag, data, extra] = sealed.split('.')
    if (version !== 'v1' || !iv || !tag || !data || extra !== undefined) throw new Error('Invalid secret format')
    for (const key of [loaded.key, loaded.previous].filter((key): key is Buffer => !!key)) {
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
        decipher.setAuthTag(Buffer.from(tag, 'base64url'))
        const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()])
        return JSON.parse(plain.toString('utf8')) as Record<string, string>
      } catch {
        /* Try only the explicitly configured previous key; never rewrite the record. */
      }
    }
    throw new SecretDecryptionError()
  } catch {
    throw new SecretDecryptionError()
  }
}
