import { ANILIST_GRAPHQL } from '../../shared/anime.ts'

/** AniList's answer to a failed request, with a message fit to show the user. */
export class AniListError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

type GraphQLResponse<T> = { data: T | null; errors?: { message: string; status?: number }[] }

/** One GraphQL request to AniList, optionally as the connected user. */
export async function anilist<T>(query: string, variables: Record<string, unknown> = {}, token?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(ANILIST_GRAPHQL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new AniListError(502, 'AniList could not be reached.')
  }
  if (response.status === 429) {
    const wait = Number(response.headers.get('retry-after') ?? 60)
    throw new AniListError(429, `AniList's rate limit was hit. Try again in ${wait} seconds.`)
  }
  const body = (await response.json().catch(() => null)) as GraphQLResponse<T> | null
  const message = body?.errors?.map((e) => e.message).join('; ')
  if (response.status === 401 || /invalid token/i.test(message ?? ''))
    throw new AniListError(401, 'AniList rejected the saved sign-in. Reconnect AniList in the Anime app settings.')
  if (!response.ok || !body?.data)
    throw new AniListError(response.ok ? 502 : response.status, message || `AniList answered ${response.status}.`)
  return body.data
}

const OAUTH = 'https://anilist.co/api/v2/oauth'

export const oauthEnv = () => ({
  clientId: process.env.ANILIST_CLIENT_ID ?? '',
  clientSecret: process.env.ANILIST_CLIENT_SECRET ?? '',
  redirectUri: process.env.ANILIST_REDIRECT_URI ?? '',
})

export const oauthConfigured = () => {
  const env = oauthEnv()
  return Boolean(env.clientId && env.clientSecret && env.redirectUri)
}

export function authorizeUrl(state: string): string {
  const env = oauthEnv()
  const params = new URLSearchParams({
    client_id: env.clientId,
    redirect_uri: env.redirectUri,
    response_type: 'code',
    state,
  })
  return `${OAUTH}/authorize?${params}`
}

/** Authorization-code exchange. AniList tokens last a year and have no refresh. */
export async function exchangeCode(code: string): Promise<{ token: string; expiresAt: number }> {
  const env = oauthEnv()
  const response = await fetch(`${OAUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: env.clientId,
      client_secret: env.clientSecret,
      redirect_uri: env.redirectUri,
      code,
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await response.json().catch(() => null)) as {
    access_token?: string
    expires_in?: number
    message?: string
    hint?: string
  } | null
  if (!response.ok || !body?.access_token)
    throw new AniListError(
      response.status,
      body?.hint || body?.message || `AniList refused the sign-in (${response.status}).`,
    )
  return { token: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 365 * 86_400) * 1000 }
}

export const VIEWER_QUERY = `query { Viewer { id name siteUrl avatar { medium } } }`
export type ViewerData = {
  Viewer: { id: number; name: string; siteUrl: string; avatar: { medium: string | null } | null }
}
