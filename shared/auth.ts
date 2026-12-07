export type Role = 'user' | 'superuser'

export type PublicUser = {
  id: string
  username: string
  createdAt: number
  /** Superusers manage accounts and the server (Management app) and may reach LAN hosts from widgets. */
  role: Role
  /** Set after an admin created the account or reset its password: choose your own on sign-in. */
  mustChangePassword: boolean
  /** Effective app restrictions for this account, resolved by the server. */
  disabledApps: string[]
}

export type AuthStatus = {
  /** No accounts exist yet; the first registration creates a superuser account. */
  setupRequired: boolean
  /** Whether new accounts can be created (always true during setup). */
  signupAllowed: boolean
  user: PublicUser | null
}

export const USERNAME_PATTERN = /^[a-z0-9_-]{2,32}$/
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 256

/** Returns an error message, or null when the credentials are acceptable for a new account. */
export function validateNewCredentials(username: string, password: string): string | null {
  if (!USERNAME_PATTERN.test(username))
    return 'Usernames are 2 to 32 characters: lowercase letters, digits, "-" or "_".'
  if (password.length < PASSWORD_MIN_LENGTH) return `Passwords need at least ${PASSWORD_MIN_LENGTH} characters.`
  if (password.length > PASSWORD_MAX_LENGTH) return `Passwords can be at most ${PASSWORD_MAX_LENGTH} characters.`
  return null
}
