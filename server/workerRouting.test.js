import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.js'

test('preview API requests fail closed when no isolated API origin is configured', async () => {
  let fetched = false
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    fetched = true
    throw new Error('Preview must not reach an upstream API.')
  }
  try {
    const response = await worker.fetch(
      new Request('https://codex-tenant-isolation-foundation-recruitos.recruitos-app.workers.dev/api/health'),
      { ASSETS: { fetch: async () => new Response('asset') } },
    )
    assert.equal(response.status, 503)
    assert.equal((await response.json()).error.includes('isolated test API'), true)
    assert.equal(fetched, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('preview API requests use only the explicitly configured preview API origin', async () => {
  const originalFetch = globalThis.fetch
  let upstreamRequest
  globalThis.fetch = async (request) => {
    upstreamRequest = request
    return Response.json({ ok: true })
  }
  try {
    const response = await worker.fetch(
      new Request('https://codex-tenant-isolation-foundation-recruitos.recruitos-app.workers.dev/api/candidates?limit=5'),
      {
        RECRUITOS_PREVIEW_API_ORIGIN: 'https://isolated-preview-api.example',
        ASSETS: { fetch: async () => new Response('asset') },
      },
    )
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { ok: true })
    assert.equal(upstreamRequest.url, 'https://isolated-preview-api.example/api/candidates?limit=5')
  } finally {
    globalThis.fetch = originalFetch
  }
})


test('native Cloudflare API fails closed when secure Supabase persistence bindings are incomplete', async () => {
  const response = await worker.fetch(
    new Request('https://recruitos.recruitos-app.workers.dev/api/health'),
    { RECRUITOS_CLOUDFLARE_API: 'true' },
  )
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match((await response.json()).error, /secure persistence bindings/)
})
