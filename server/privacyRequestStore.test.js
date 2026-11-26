import test from 'node:test'
import assert from 'node:assert/strict'
import { createPrivacyRequestRepository } from './privacyRequestStore.js'

const tenantId = '11111111-1111-4111-8111-111111111111'
const otherTenant = '33333333-3333-4333-8333-333333333333'
const eventId = '22222222-2222-4222-8222-222222222222'
const serviceRoleKey = 'test-service-role-secret'

function response(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
function repository(fetchImpl = async () => response({ saved: true, duplicate: false, requestId: 'privacy:1', version: 1 })) {
  const calls = []
  const store = createPrivacyRequestRepository({
    supabaseUrl: 'https://project.supabase.co',
    serviceRoleKey,
    tenantId,
    fetchImpl: async (url, init) => { calls.push({ url: String(url), init }); return fetchImpl(url, init) },
  })
  return { store, calls }
}
function initialRequest(overrides = {}) {
  return {
    id: 'privacy:1', tenantId, subjectRef: 'candidate:1', requesterRef: 'candidate:1',
    requesterType: 'data_subject', requestType: 'access', channel: 'portal',
    requestedCategories: ['profile'], policyVersion: 'policy-v1', privacyNoticeVersion: 'notice-v1',
    sourceReference: null, reasonCode: null, status: 'received', verificationStatus: 'pending',
    receivedAt: '2026-11-26T10:00:00.000Z', dueAt: null, identityVerifiedAt: null,
    identityVerifiedBy: null, legalHold: null, fulfilledAt: null, fulfilledBy: null,
    completionRef: null, createdBy: 'owner:1', createdAt: '2026-11-26T10:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z',
    events: [{ id: eventId, type: 'request_received', at: '2026-11-26T10:00:00.000Z', actorId: 'owner:1', actorRole: 'owner', changedFields: ['status', 'verificationStatus'] }],
    ...overrides,
  }
}

test('constructor requires HTTPS origin, service key and UUID tenant', () => {
  assert.throws(() => createPrivacyRequestRepository({ supabaseUrl: 'http://project.supabase.co', serviceRoleKey, tenantId }), /HTTPS/)
  assert.throws(() => createPrivacyRequestRepository({ supabaseUrl: 'https://project.supabase.co', serviceRoleKey: '', tenantId }), /service key/)
  assert.throws(() => createPrivacyRequestRepository({ supabaseUrl: 'https://project.supabase.co', serviceRoleKey, tenantId: 'tenant-1' }), /UUID/)
})

test('create binds tenant and sends only the initial event through the server RPC', async () => {
  const { store, calls } = repository()
  const result = await store.create(initialRequest())
  assert.deepEqual(result, { saved: true, duplicate: false, requestId: 'privacy:1', version: 1 })
  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /rpc\/recruitos_create_privacy_request$/)
  assert.equal(calls[0].init.headers.apikey, serviceRoleKey)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + serviceRoleKey)
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.p_tenant_id, tenantId)
  assert.equal(body.p_request.id, 'privacy:1')
  assert.equal('events' in body.p_request, false)
  assert.equal(body.p_event.id, eventId)
})

test('create refuses cross-tenant requests before making a network call', async () => {
  const { store, calls } = repository()
  await assert.rejects(() => store.create(initialRequest({ tenantId: otherTenant })), /another tenant/)
  assert.equal(calls.length, 0)
})

test('create requires one server-attributed request_received event', async () => {
  const { store, calls } = repository()
  await assert.rejects(() => store.create(initialRequest({ events: [] })), /event history/)
  await assert.rejects(() => store.create(initialRequest({ events: [{ ...initialRequest().events[0], actorId: 'other:actor' }] })), /creator/)
  assert.equal(calls.length, 0)
})

test('transition sends an optimistic version and exactly one appended event', async () => {
  const { store, calls } = repository(async () => response({ saved: false, reason: 'conflict', requestId: 'privacy:1', version: 3 }))
  const current = initialRequest()
  const next = {
    ...current, status: 'in_review', updatedAt: '2026-11-26T10:02:00.000Z',
    events: [...current.events, { id: '44444444-4444-4444-8444-444444444444', type: 'review_started', at: '2026-11-26T10:02:00.000Z', actorId: 'owner:1', actorRole: 'owner', changedFields: ['status'] }],
  }
  const result = await store.transition(current, next, 2)
  assert.deepEqual(result, { saved: false, duplicate: false, reason: 'conflict', requestId: 'privacy:1', version: 3 })
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.p_expected_version, 2)
  assert.equal(body.p_event.type, 'review_started')
  assert.equal('events' in body.p_request, false)
})

test('transition rejects cross-tenant or mismatched request identity before RPC', async () => {
  const { store, calls } = repository()
  const current = initialRequest()
  const next = { ...current, events: [...current.events, { id: '44444444-4444-4444-8444-444444444444', type: 'review_started', at: current.updatedAt, actorId: 'owner:1', changedFields: ['status'] }] }
  await assert.rejects(() => store.transition(current, { ...next, tenantId: otherTenant }, 1), /tenant or request identity/)
  await assert.rejects(() => store.transition(current, { ...next, id: 'privacy:2' }, 1), /tenant or request identity/)
  assert.equal(calls.length, 0)
})

test('transition requires a positive safe version and a single new event', async () => {
  const { store, calls } = repository()
  const current = initialRequest()
  await assert.rejects(() => store.transition(current, current, 1), /append exactly one event/)
  const next = { ...current, events: [...current.events, ...current.events, { ...current.events[0], id: '55555555-5555-4555-8555-555555555555' }] }
  await assert.rejects(() => store.transition(current, next, 1), /append exactly one event/)
  const oneEvent = { ...current, events: [...current.events, { id: '44444444-4444-4444-8444-444444444444', type: 'review_started', at: current.updatedAt, actorId: 'owner:1', changedFields: ['status'] }] }
  await assert.rejects(() => store.transition(current, oneEvent, 0), /version is invalid/)
  assert.equal(calls.length, 0)
})

test('get uses the bound tenant and opaque request ID', async () => {
  const { store, calls } = repository(async () => response({ id: 'privacy:1', tenantId }))
  const result = await store.get('privacy:1')
  assert.equal(result.id, 'privacy:1')
  const body = JSON.parse(calls[0].init.body)
  assert.deepEqual(body, { p_tenant_id: tenantId, p_request_id: 'privacy:1' })
})

test('get returns null for a request that does not exist', async () => {
  const { store } = repository(async () => response(null))
  assert.equal(await store.get('privacy:missing'), null)
})

test('list validates status and bounded pagination before RPC', async () => {
  const { store, calls } = repository(async () => response({ items: [], total: 0, limit: 25, offset: 0 }))
  assert.deepEqual(await store.list(), { items: [], total: 0, limit: 25, offset: 0 })
  await assert.rejects(() => store.list({ status: 'unknown' }), /status filter/)
  await assert.rejects(() => store.list({ limit: 101 }), /pagination/)
  await assert.rejects(() => store.list({ offset: -1 }), /pagination/)
  assert.equal(calls.length, 1)
})

test('non-success RPC response fails closed without echoing secret values', async () => {
  const { store } = repository(async () => response({ message: serviceRoleKey }, 503))
  await assert.rejects(() => store.get('privacy:1'), (error) => {
    assert.match(error.message, /HTTP 503/)
    assert.equal(error.message.includes(serviceRoleKey), false)
    return true
  })
})

test('malformed RPC payloads are rejected', async () => {
  const { store } = repository(async () => response({ saved: true }))
  await assert.rejects(() => store.list(), /unexpected result/)
})
