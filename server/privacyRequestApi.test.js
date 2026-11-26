import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPrivacyRequestApi } from './privacyRequestApi.js'

const tenantId = '11111111-1111-4111-8111-111111111111'
const otherTenant = '33333333-3333-4333-8333-333333333333'
const owner = { id: 'owner:1', isOwner: true, roleId: 'owner' }
const member = { id: 'member:1', isOwner: false, roleId: 'recruiter' }
const input = {
  id: 'privacy:1',
  subjectRef: 'candidate:123',
  requesterRef: 'candidate:123',
  requesterType: 'data_subject',
  requestType: 'erasure',
  channel: 'portal',
  requestedCategories: ['profile', 'resume'],
  policyVersion: 'policy-v1',
  privacyNoticeVersion: 'notice-v1',
}

function fixture({ repository = null, times = [] } = {}) {
  let index = 0
  const api = createPrivacyRequestApi({
    repository,
    tenantId,
    now: () => times[index++] || '2026-11-26T10:00:00.000Z',
  })
  return (overrides = {}) => api({
    method: 'POST',
    pathname: '/api/privacy/requests',
    searchParams: new URLSearchParams(),
    body: input,
    actor: owner,
    ...overrides,
  })
}

function memoryRepository() {
  const records = new Map()
  return {
    records,
    async create(request) {
      const existing = records.get(request.id)
      if (existing) return { saved: true, duplicate: true, requestId: request.id, version: existing.version }
      records.set(request.id, structuredClone({ ...request, version: 1 }))
      return { saved: true, duplicate: false, requestId: request.id, version: 1 }
    },
    async get(id) { return records.has(id) ? structuredClone(records.get(id)) : null },
    async list({ status, limit, offset }) {
      const all = [...records.values()].filter((item) => !status || item.status === status)
      return {
        items: all.slice(offset, offset + limit).map(({ id, requestType, status: state, verificationStatus, requestedCategories, receivedAt, dueAt, updatedAt, events, legalHold, version }) => ({
          id, requestType, status: state, verificationStatus, requestedCategories, receivedAt, dueAt, updatedAt, eventCount: events.length, legalHoldActive: Boolean(legalHold?.active), version,
        })),
        total: all.length, limit, offset,
      }
    },
    async transition(current, next, expectedVersion) {
      const saved = records.get(current.id)
      if (!saved || saved.version !== expectedVersion) return { saved: false, reason: 'conflict', requestId: current.id, version: saved?.version || 0 }
      const version = saved.version + 1
      records.set(current.id, structuredClone({ ...next, version }))
      return { saved: true, duplicate: false, requestId: current.id, version }
    },
  }
}

test('privacy API requires an authenticated active owner and never falls back to memory', async () => {
  const noStore = fixture() 
  assert.equal((await noStore({ actor: null })).status, 401)
  assert.equal((await noStore({ actor: member })).status, 403)
  const unavailable = fixture({ repository: null })
  assert.equal((await unavailable()).status, 503)
})

test('request creation injects the server tenant and returns durable version metadata', async () => {
  const repository = memoryRepository()
  const call = fixture({ repository })
  const response = await call()
  assert.equal(response.status, 201)
  assert.equal(response.body.request.tenantId, tenantId)
  assert.equal(response.body.request.createdBy, owner.id)
  assert.equal(response.body.request.version, 1)
  assert.equal(repository.records.size, 1)
})

test('request creation retries with the same opaque ID return the existing durable request', async () => {
  const repository = memoryRepository()
  const call = fixture({ repository })
  assert.equal((await call()).status, 201)
  const retry = await call()
  assert.equal(retry.status, 200)
  assert.equal(retry.body.duplicate, true)
  assert.equal(retry.body.request.version, 1)
  assert.equal(repository.records.size, 1)
  const conflict = await call({ body: { ...input, subjectRef: 'candidate:456' } })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.code, 'PRIVACY_REQUEST_ID_CONFLICT')
})

test('concurrent create with the same ID but different immutable scope returns a conflict', async () => {
  const repository = memoryRepository()
  repository.create = async (request) => {
    const competing = { ...request, subjectRef: 'candidate:other', events: request.events.map((event) => ({ ...event })) }
    repository.records.set(request.id, structuredClone({ ...competing, version: 1 }))
    throw new Error('duplicate request ID')
  }
  const response = await fixture({ repository })()
  assert.equal(response.status, 409)
  assert.equal(response.body.code, 'PRIVACY_REQUEST_ID_CONFLICT')
})

test('request creation rejects tenant spoofing, personal references and unsupported fields', async () => {
  const call = fixture({ repository: memoryRepository() })
  assert.equal((await call({ body: { ...input, tenantId: otherTenant } })).status, 400)
  assert.equal((await call({ body: { ...input, subjectRef: 'person@example.test' } })).status, 400)
  assert.equal((await call({ body: { ...input, candidateName: 'Private Name' } })).status, 400)
})

test('list is owner-only, status-filtered and bounded', async () => {
  const repository = memoryRepository()
  const call = fixture({ repository })
  await call()
  const response = await call({ method: 'GET', pathname: '/api/privacy/requests', body: {} })
  assert.equal(response.status, 200)
  assert.equal(response.body.total, 1)
  assert.equal(response.body.requests[0].subjectRef, undefined)
  assert.equal((await call({ method: 'GET', pathname: '/api/privacy/requests', searchParams: new URLSearchParams('limit=1000'), body: {} })).status, 400)
})

test('detail lookup is tenant-bound and hides missing requests', async () => {
  const repository = memoryRepository()
  const call = fixture({ repository })
  await call()
  const response = await call({ method: 'GET', pathname: '/api/privacy/requests/privacy%3A1', body: {} })
  assert.equal(response.status, 200)
  assert.equal(response.body.request.tenantId, tenantId)
  repository.get = async () => ({ id: 'privacy:1', tenantId: otherTenant, events: [] })
  assert.equal((await call({ method: 'GET', pathname: '/api/privacy/requests/privacy%3A1', body: {} })).status, 404)
})

test('review transitions use expected version and reject stale writes', async () => {
  const repository = memoryRepository()
  const call = fixture({ repository, times: [
    '2026-11-26T10:00:00.000Z',
    '2026-11-26T10:01:00.000Z',
    '2026-11-26T10:02:00.000Z',
  ] })
  await call()
  const verified = await call({
    pathname: '/api/privacy/requests/privacy%3A1/transition',
    body: { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:1', expectedVersion: 1 },
  })
  assert.equal(verified.status, 200)
  assert.equal(verified.body.request.version, 2)
  const stale = await call({
    pathname: '/api/privacy/requests/privacy%3A1/transition',
    body: { type: 'start_review', expectedVersion: 1 },
  })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.code, 'PRIVACY_VERSION_CONFLICT')
})

test('API refuses all fulfilment claims until delivery and erasure executors are implemented', async () => {
  const repository = memoryRepository()
  const call = fixture({ repository })
  await call()
  const response = await call({
    pathname: '/api/privacy/requests/privacy%3A1/transition',
    body: { type: 'fulfill', actionType: 'erasure_plan_executed', completionRef: 'execution:1', expectedVersion: 1 },
  })
  assert.equal(response.status, 409)
  assert.equal(response.body.code, 'PRIVACY_FULFILMENT_NOT_READY')
})


test('local API mounts privacy routes behind session auth and a bounded request body', () => {
  const source = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(source, /createPrivacyRequestRepository/)
  assert.match(source, /serviceRoleKey:\s*process\.env\.SUPABASE_SECRET_KEY/)
  assert.match(source, /const actor = userForRequest\(request\)[\s\S]{0,260}handlePrivacyRequestApi/)
  assert.match(source, /bodyOf\(request, 32_000\)/)
  assert.match(source, /if \(cloudPersistenceEnabled\)[\s\S]{0,240}createPrivacyRequestRepository/)
})

test('browser entrypoint does not import the server-only privacy repository or service key', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /privacyRequestStore|SUPABASE_SECRET_KEY/)
})

test('unknown privacy paths are not handled by the privacy API', async () => {
  const call = fixture({ repository: memoryRepository() })
  assert.equal(await call({ pathname: '/api/privacy/requests-extra' }), null)
})
