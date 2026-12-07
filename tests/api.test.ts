import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError, apiRequest, onUnauthorized } from '../src/os/api'

test('API requests preserve caller headers and encode JSON without mutating the input', async (t) => {
  const calls: { path: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    calls.push({ path, init })
    return Response.json({ saved: true })
  })
  const headers = new Headers({ 'X-Request-ID': 'fixture', 'Content-Type': 'text/plain' })
  assert.deepEqual(await apiRequest('/notes', { method: 'PUT', headers, json: { title: 'Hello' } }), { saved: true })
  assert.equal(calls[0].path, '/api/notes')
  assert.equal(calls[0].init.credentials, 'same-origin')
  assert.equal(new Headers(calls[0].init.headers).get('X-Request-ID'), 'fixture')
  assert.equal(new Headers(calls[0].init.headers).get('Content-Type'), 'application/json')
  assert.equal(headers.get('Content-Type'), 'text/plain')
  assert.equal(calls[0].init.body, '{"title":"Hello"}')

  const body = new Blob(['audio'], { type: 'audio/webm' })
  await apiRequest('/fixture', { method: 'PUT', headers: [['Content-Type', 'audio/webm']], body })
  assert.equal(new Headers(calls[1].init.headers).get('Content-Type'), 'audio/webm')
  assert.equal(calls[1].init.body, body)
})

test('API failures keep server messages, signal expired sessions, and allow empty success responses', async (t) => {
  let response = new Response(null, { status: 204 })
  t.mock.method(globalThis, 'fetch', async () => response)
  assert.equal(await apiRequest('/notes/fixture', { method: 'DELETE' }), undefined)
  let expired = 0
  onUnauthorized(() => expired++)
  response = Response.json({ error: 'Session expired' }, { status: 401 })
  await assert.rejects(
    apiRequest('/notes'),
    (error: unknown) => error instanceof ApiError && error.status === 401 && error.message === 'Session expired',
  )
  assert.equal(expired, 1)
  response = Response.json({ error: 'Wrong password' }, { status: 401 })
  await assert.rejects(apiRequest('/auth/login'), /Wrong password/)
  assert.equal(expired, 1)
  response = new Response('Not found', { status: 404 })
  await assert.rejects(apiRequest('/missing'), /restart the API/)
})
