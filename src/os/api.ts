/** Error returned by the FoxOS API, carrying the server's message when it sent one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

let unauthorizedListener: (() => void) | null = null

/** Called when a data request fails because the session ended (expired, signed out elsewhere, password changed). */
export function onUnauthorized(listener: () => void) {
  unauthorizedListener = listener
}

export async function apiRequest<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init
  const headers = new Headers(rest.headers)
  if (json !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetch(`/api${path}`, {
    ...rest,
    credentials: 'same-origin',
    headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    // A 404 without a JSON error body comes from a server that doesn't have this route at all,
    // which in practice means the API process is older than this build of the web app.
    const fallback =
      response.status === 404
        ? `The FoxOS server doesn't support ${rest.method ?? 'GET'} /api${path}. It is probably running an older version than this page; restart the API.`
        : `FoxOS API ${rest.method ?? 'GET'} ${path} failed: ${response.status}`
    const error = new ApiError(response.status, body?.error ?? fallback)
    if (response.status === 401 && !path.startsWith('/auth/')) unauthorizedListener?.()
    throw error
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}
