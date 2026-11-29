import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { handleAiConsentRoute } from './aiConsentRoutes.js'

const ownerId = 'owner-user-1'
const candidateId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const auditId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const origin = 'https://recruitos.test'

function context({ owner = true, consent = {} } = {}) {
  const calls = []
  return {
    calls,
    sessions: { get: async (token) => token === 'session-token' ? { userId: ownerId, expiresAt: 2_000_000 } : null, revoke: async () => {} },
    stores: { readStore: async (name) => name === 'users' ? [{ id: ownerId, active: true, isOwner: owner }] : [] },
    consent: {
      readConsent: async (input) => { calls.push(['read', input]); return { tenant: { status: 'granted' }, candidate: input.subjectRef ? { subjectRef: input.subjectRef, status: 'withdrawn' } : null } },
      setConsent: async (input) => { calls.push(['set', input]); return { allowed: true, duplicate: false, scope: input.scope, subjectRef: input.subjectRef, status: input.action === 'grant' ? 'granted' : 'withdrawn', consentVersion: input.consentVersion, auditReference: auditId, recordedAt: '2026-11-28T07:00:00Z' } },
      ...consent,
    },
    cryptoImpl: webcrypto,
    now: () => 1_000_000,
  }
}
function request(method, body = null, { originHeader = origin, headerKey = null, subjectRef = null } = {}) {
  const headers = { Cookie: 'recruitos_session=session-token' }
  if (originHeader !== null) headers.Origin = originHeader
  if (body) {
    headers['Content-Type'] = 'application/json'
    if (headerKey !== null) headers['Idempotency-Key'] = headerKey
  }
  const query = subjectRef ? '?subjectRef=' + encodeURIComponent(subjectRef) : ''
  return new Request(origin + '/api/ai/consent' + query, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) })
}
const baseBody = {
  scope: 'tenant', subjectRef: null, action: 'grant', consentVersion: 'external-ai-v1',
  evidenceRef: 'CONSENT-DOC-123', idempotencyKey: 'consent-key-1234', confirm: 'RECORD_AI_CONSENT',
}

test('reads tenant consent status without exposing evidence references', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('GET'), ctx)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.consent.tenant.status, 'granted')
  assert.equal(body.consent.candidate, null)
  assert.equal(ctx.calls[0][0], 'read')
})
test('reads candidate consent status using an opaque UUID reference', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('GET', null, { subjectRef: candidateId }), ctx)
  assert.equal(response.status, 200)
  assert.equal(ctx.calls[0][1].subjectRef, candidateId)
})
test('records an owner-approved tenant consent grant with hashed evidence and matching idempotency', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('POST', baseBody, { headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 200)
  const call = ctx.calls.find((item) => item[0] === 'set')[1]
  assert.equal(call.scope, 'tenant')
  assert.equal(call.subjectRef, null)
  assert.equal(call.action, 'grant')
  assert.match(call.evidenceRefHash, /^[0-9a-f]{64}$/)
  assert.match(call.requestHash, /^[0-9a-f]{64}$/)
})
test('records candidate consent withdrawal only for an opaque candidate UUID', async () => {
  const ctx = context()
  const body = { ...baseBody, scope: 'candidate', subjectRef: candidateId, action: 'withdraw', confirm: 'WITHDRAW_AI_CONSENT' }
  const response = await handleAiConsentRoute(request('POST', body, { headerKey: body.idempotencyKey }), ctx)
  assert.equal(response.status, 200)
  const call = ctx.calls.find((item) => item[0] === 'set')[1]
  assert.equal(call.scope, 'candidate')
  assert.equal(call.subjectRef, candidateId)
  assert.equal(call.action, 'withdraw')
})
test('rejects missing Origin on consent mutation', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('POST', baseBody, { originHeader: null, headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 403)
  assert.equal(ctx.calls.length, 0)
})
test('rejects non-owner consent mutation', async () => {
  const ctx = context({ owner: false })
  const response = await handleAiConsentRoute(request('POST', baseBody, { headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 403)
  assert.equal(ctx.calls.length, 0)
})
test('rejects mismatched header/body idempotency keys', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('POST', baseBody, { headerKey: 'different-key-1234' }), ctx)
  assert.equal(response.status, 400)
  assert.equal(ctx.calls.length, 0)
})
test('rejects unsupported or sensitive request fields', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('POST', { ...baseBody, tenantId: 'another-tenant' }, { headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 400)
  assert.equal(ctx.calls.length, 0)
})
test('rejects a candidate reference that is not a UUID', async () => {
  const ctx = context()
  const body = { ...baseBody, scope: 'candidate', subjectRef: 'candidate-1' }
  const response = await handleAiConsentRoute(request('POST', body, { headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 400)
  assert.equal(ctx.calls.length, 0)
})
test('rejects unknown methods before calling the repository', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(request('DELETE'), ctx)
  assert.equal(response.status, 405)
  assert.equal(ctx.calls.length, 0)
})
test('returns 503 when durable consent persistence is unavailable', async () => {
  const ctx = context({ consent: { setConsent: async () => { throw new Error('unavailable') } } })
  const response = await handleAiConsentRoute(request('POST', baseBody, { headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 503)
});


test('rejects oversized consent mutations before durable persistence', async () => {
  const ctx = context()
  const body = { ...baseBody, padding: 'x'.repeat(17_000) }
  const response = await handleAiConsentRoute(request('POST', body, { headerKey: baseBody.idempotencyKey }), ctx)
  assert.equal(response.status, 413)
  assert.equal(ctx.calls.length, 0)
})

test('requires JSON content type for consent mutations', async () => {
  const ctx = context()
  const response = await handleAiConsentRoute(new Request(origin + '/api/ai/consent', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=session-token', Origin: origin, 'Content-Type': 'text/plain', 'Idempotency-Key': baseBody.idempotencyKey },
    body: JSON.stringify(baseBody),
  }), ctx)
  assert.equal(response.status, 415)
  assert.equal(ctx.calls.length, 0)
})
