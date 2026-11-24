import test from 'node:test'
import assert from 'node:assert/strict'
import { dispatchNodeHandler } from './cloudflareHttp.js'

test('Fetch adapter exposes Node-style request metadata and body chunks', async () => {
  const request = new Request('https://recruitos.example/api/workspace?view=full', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-RecruitOS-Tenant-Id': 'tenant-id' },
    body: JSON.stringify({ workspace: 'demo' }),
  })

  const response = await dispatchNodeHandler(request, async (req, res) => {
    assert.equal(req.method, 'POST')
    assert.equal(req.url, '/api/workspace?view=full')
    assert.equal(req.headers['x-recruitos-tenant-id'], 'tenant-id')
    assert.equal(req.socket.remoteAddress, 'cloudflare-edge')
    let raw = ''
    for await (const chunk of req) raw += chunk.toString('utf8')
    res.writeHead(201, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ received: JSON.parse(raw) }))
  })

  assert.equal(response.status, 201)
  assert.deepEqual(await response.json(), { received: { workspace: 'demo' } })
})

test('Fetch adapter preserves response headers and emits finish listeners', async () => {
  const request = new Request('https://recruitos.example/api/health')
  let finished = false
  const response = await dispatchNodeHandler(request, async (_req, res) => {
    res.on('finish', () => { finished = true })
    res.setHeader('Cache-Control', 'no-store')
    res.writeHead(200, { 'X-Request-Id': 'test-request' })
    res.end('ok')
  })

  assert.equal(await response.text(), 'ok')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('x-request-id'), 'test-request')
  assert.equal(finished, true)
})

test('Fetch adapter suppresses response bodies for HEAD requests', async () => {
  const request = new Request('https://recruitos.example/api/health', { method: 'HEAD' })
  const response = await dispatchNodeHandler(request, async (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end('{"status":"ok"}')
  })

  assert.equal(response.status, 200)
  assert.equal(await response.text(), '')
})
