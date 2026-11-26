import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createPrivacyRequest,
  getPrivacyRequest,
  listPrivacyRequests,
  transitionPrivacyRequest,
} from '../src/privacyRequestClient.js'

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload }
}

test('privacy queue uses same-origin credentials and bounded server pagination', async () => {
  let captured
  const result = await listPrivacyRequests({ status: 'in_review', limit: 25, offset: 50 }, async (url, options) => {
    captured = { url, options }
    return response({ requests: [], total: 50, limit: 25, offset: 50 })
  })
  assert.equal(captured.url, '/api/privacy/requests?limit=25&offset=50&status=in_review')
  assert.equal(captured.options.credentials, 'same-origin')
  assert.equal(captured.options.method, 'GET')
  assert.equal(result.total, 50)
})

test('privacy queue omits the status filter for the all-status view', async () => {
  let requestedUrl = ''
  await listPrivacyRequests({ status: 'all' }, async (url) => {
    requestedUrl = url
    return response({ requests: [], total: 0, limit: 25, offset: 0 })
  })
  assert.equal(requestedUrl.includes('status='), false)
})

test('privacy queue rejects unsafe page sizes and offsets before making a request', async () => {
  let called = false
  const fetcher = async () => { called = true; return response({ requests: [], total: 0, limit: 25, offset: 0 }) }
  await assert.rejects(() => listPrivacyRequests({ limit: 101 }, fetcher), /between 1 and 100/)
  await assert.rejects(() => listPrivacyRequests({ offset: -1 }, fetcher), /outside the allowed range/)
  assert.equal(called, false)
})

test('request intake posts only to the same-origin API and returns the durable request', async () => {
  const request = { subjectRef: 'candidate:42', requesterRef: 'candidate:42', requestType: 'access' }
  let captured
  const result = await createPrivacyRequest(request, async (url, options) => {
    captured = { url, options }
    return response({ request: { id: 'privacy:42', version: 1 }, duplicate: false }, 201)
  })
  assert.equal(captured.url, '/api/privacy/requests')
  assert.equal(captured.options.credentials, 'same-origin')
  assert.equal(captured.options.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(captured.options.body), request)
  assert.equal(result.request.version, 1)
})

test('detail requests encode opaque IDs and require an event history', async () => {
  let requestedUrl = ''
  const request = await getPrivacyRequest('privacy:42/one', async (url) => {
    requestedUrl = url
    return response({ request: { id: 'privacy:42/one', events: [] } })
  })
  assert.equal(requestedUrl, '/api/privacy/requests/privacy%3A42%2Fone')
  assert.equal(request.id, 'privacy:42/one')
})

test('review transitions post the optimistic version and return the updated request', async () => {
  let captured
  const command = { type: 'start_review', expectedVersion: 2 }
  const result = await transitionPrivacyRequest('privacy:42', command, async (url, options) => {
    captured = { url, options }
    return response({ request: { id: 'privacy:42', version: 3 }, duplicate: false })
  })
  assert.equal(captured.url, '/api/privacy/requests/privacy%3A42/transition')
  assert.equal(captured.options.method, 'POST')
  assert.deepEqual(JSON.parse(captured.options.body), command)
  assert.equal(result.request.version, 3)
})

test('API errors retain safe HTTP status and domain code for conflict handling', async () => {
  await assert.rejects(
    () => transitionPrivacyRequest('privacy:42', { type: 'approve', expectedVersion: 1 }, async () => response({
      error: 'Privacy request changed. Refresh the request.',
      code: 'PRIVACY_VERSION_CONFLICT',
    }, 409)),
    (error) => error.status === 409 && error.code === 'PRIVACY_VERSION_CONFLICT'
  )
})

test('network failures are translated without exposing fetch internals', async () => {
  await assert.rejects(
    () => listPrivacyRequests({}, async () => { throw new Error('socket secret detail') }),
    (error) => error.message.includes('Could not reach') && !error.message.includes('socket secret detail')
  )
})

test('malformed queue payloads and missing detail events fail closed', async () => {
  await assert.rejects(() => listPrivacyRequests({}, async () => response({ requests: {}, total: 0 })), /queue response is incomplete/)
  await assert.rejects(() => getPrivacyRequest('privacy:42', async () => response({ request: { id: 'privacy:42' } })), /detail response is incomplete/)
})

test('review client refuses missing or invalid optimistic versions', async () => {
  let called = false
  const fetcher = async () => { called = true; return response({ request: { id: 'privacy:42', version: 2 } }) }
  await assert.rejects(() => transitionPrivacyRequest('privacy:42', { type: 'approve' }, fetcher), /current privacy request version/)
  assert.equal(called, false)
})
