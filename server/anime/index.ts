import { appAllowed, requireApp } from '../appAccess.ts'
import { randomBytes } from 'node:crypto'
import { Router, type Response } from 'express'
import {
  ANILIST_CONNECTED_MESSAGE,
  ANIME_SETTINGS_KEY,
  defaultAnimeSettings,
  type AnimeSettings,
  type AnimeStatus,
} from '../../shared/anime.ts'
import { currentUserId, requireAuth } from '../auth.ts'
import * as db from '../db.ts'
import { open, seal, secretsConfigured } from '../secrets.ts'
import { createCache } from '../widgets/outbound.ts'
import {
  anilist,
  AniListError,
  authorizeUrl,
  exchangeCode,
  oauthConfigured,
  VIEWER_QUERY,
  type ViewerData,
} from './anilist.ts'
import { animeWorkerEnabled, syncLists, workerState } from './worker.ts'

const MAX_QUERY_BYTES = 20_000
// Keyed by user: a connected user's private list must never be served to someone else.
const queryCache = createCache(60_000)

/** OAuth `state` values waiting for AniList to send the user back, mapped to who started the sign-in. */
const pendingStates = new Map<string, { userId: string; at: number }>()
const STATE_TTL_MS = 10 * 60_000

export const animeRouter = Router()

/**
 * AniList redirects here after sign-in. It is deliberately not behind requireAuth: the session
 * cookie is SameSite=Strict, so the browser doesn't send it on a redirect coming from anilist.co.
 * The single-use `state` created by /auth/start identifies the user instead.
 */
animeRouter.get('/auth/callback', async (req, res) => {
  const state = String(req.query.state ?? '')
  const pending = pendingStates.get(state)
  pendingStates.delete(state)
  if (!pending || Date.now() - pending.at > STATE_TTL_MS)
    return void callbackPage(res, false, 'This sign-in link expired. Start again from the Anime app.')
  const user = await db.findUserById(pending.userId)
  if (!user || user.disabled_at || !appAllowed(user, 'anime'))
    return void callbackPage(res, false, 'Anime is no longer available for this account.')
  if (req.query.error) return void callbackPage(res, false, 'AniList sign-in was cancelled.')
  try {
    const { token, expiresAt } = await exchangeCode(String(req.query.code ?? ''))
    const { Viewer } = await anilist<ViewerData>(VIEWER_QUERY, {}, token)
    await db.putAniList(pending.userId, {
      anilist_id: Viewer.id,
      name: Viewer.name,
      avatar: Viewer.avatar?.medium ?? null,
      site_url: Viewer.siteUrl,
      token: seal({ token }),
      expires_at: expiresAt,
    })
    queryCache.deletePrefix(`${pending.userId}|`)
    callbackPage(res, true, `Connected as ${Viewer.name}.`)
  } catch (error) {
    callbackPage(res, false, error instanceof AniListError ? error.message : 'Signing in to AniList failed.')
  }
})

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Shown in the sign-in popup: tells the Anime app (same origin only) and closes itself. */
function callbackPage(res: Response, ok: boolean, message: string) {
  res.status(ok ? 200 : 400).type('html').send(`<!doctype html>
<meta charset="utf-8"><title>AniList · FoxOS</title>
<body style="font:15px system-ui;background:#14161c;color:#e8e8ea;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><p>${escapeHtml(message)}</p><p style="opacity:.6">You can close this window.</p></div>
<script>
if (window.opener) window.opener.postMessage(${JSON.stringify({ type: ANILIST_CONNECTED_MESSAGE, ok })}, location.origin)
${ok ? 'setTimeout(() => window.close(), 800)' : ''}
</script>`)
}

animeRouter.use(requireAuth, requireApp('anime'))

async function tokenFor(userId: string): Promise<string | null> {
  const row = await db.getAniList(userId)
  if (!row || row.expires_at <= Date.now()) return null
  try {
    return open(row.token).token ?? null
  } catch {
    return null
  }
}

animeRouter.get('/status', async (_req, res) => {
  const userId = currentUserId(res)
  const row = await db.getAniList(userId)
  const state = await workerState(userId)
  const connected = !!row && row.expires_at > Date.now() && (await tokenFor(userId)) !== null
  const body: AnimeStatus = {
    configured: oauthConfigured(),
    canStoreToken: secretsConfigured(),
    connected,
    viewer: row ? { id: row.anilist_id, name: row.name, avatar: row.avatar, siteUrl: row.site_url } : null,
    expiresAt: row?.expires_at ?? null,
    worker: animeWorkerEnabled(),
    lastSyncAt: state.lastSyncAt,
    lastSyncError: state.lastSyncError,
  }
  res.json(body)
})

/** Opened in a popup by the Anime app; sends the browser on to AniList's consent screen. */
animeRouter.get('/auth/start', (_req, res) => {
  if (!oauthConfigured())
    return void res
      .status(503)
      .type('text')
      .send(
        'AniList sign-in is not set up on this FoxOS server (ANILIST_CLIENT_ID, ANILIST_CLIENT_SECRET, ANILIST_REDIRECT_URI).',
      )
  if (!secretsConfigured())
    return void res.status(503).type('text').send('The FoxOS server cannot store tokens yet: set WIDGET_SECRET_KEY.')
  for (const [key, value] of pendingStates) if (Date.now() - value.at > STATE_TTL_MS) pendingStates.delete(key)
  const state = randomBytes(24).toString('base64url')
  pendingStates.set(state, { userId: currentUserId(res), at: Date.now() })
  res.redirect(authorizeUrl(state))
})

animeRouter.post('/auth/disconnect', async (_req, res) => {
  const userId = currentUserId(res)
  await db.deleteAniList(userId)
  queryCache.deletePrefix(`${userId}|`)
  res.status(204).end()
})

/** Runs the AniList list sync now (the worker also does it hourly). */
animeRouter.post('/sync', async (_req, res) => {
  const userId = currentUserId(res)
  const settings = {
    ...defaultAnimeSettings(),
    ...(((await db.getOne(userId, 'kv', ANIME_SETTINGS_KEY))?.value as Partial<AnimeSettings>) ?? {}),
  }
  try {
    res.json(await syncLists(userId, settings))
  } catch (error) {
    if (!(error instanceof AniListError)) throw error
    res.status(error.status === 401 ? 401 : 502).json({ error: error.message })
  }
})

const isMutation = (query: string) => /^\s*(#[^\n]*\n\s*)*mutation\b/.test(query)

/**
 * Forwards the Anime app's GraphQL to AniList, signed in as the user when they connected their
 * account. The token stays here; only AniList's response goes back.
 */
animeRouter.post('/graphql', async (req, res) => {
  const { query, variables } = (req.body ?? {}) as { query?: unknown; variables?: unknown }
  if (typeof query !== 'string' || (variables !== undefined && (typeof variables !== 'object' || variables === null)))
    return void res.status(400).json({ error: 'Send { query, variables }.' })
  const body = JSON.stringify({ query, variables: variables ?? {} })
  if (body.length > MAX_QUERY_BYTES) return void res.status(413).json({ error: 'Query too large.' })
  const userId = currentUserId(res)
  const token = await tokenFor(userId)
  const mutation = isMutation(query)
  if (mutation && !token) return void res.status(401).json({ error: 'Connect AniList to change your list.' })
  try {
    const run = () => anilist<unknown>(query, (variables ?? {}) as Record<string, unknown>, token ?? undefined)
    if (mutation) {
      const data = await run()
      // Lists and stats just changed; don't serve them from cache.
      queryCache.deletePrefix(`${userId}|`)
      return void res.json({ data })
    }
    res.json({ data: await queryCache.get(`${userId}|${token ? 'auth' : 'anon'}|${body}`, run) })
  } catch (error) {
    if (!(error instanceof AniListError)) throw error
    res.status(error.status === 429 ? 429 : error.status === 401 ? 401 : 502).json({ error: error.message })
  }
})
