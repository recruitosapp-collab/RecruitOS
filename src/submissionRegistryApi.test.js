import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildSubmissionRegistryRequest,
  fetchSubmissionRegistryPage,
  normalizeSubmissionRegistryApiPage,
} from './submissionRegistryApi.js'

const row = {
  id: 'SUB-001',
  candidateId: 'candidate-1',
  candidate: 'Asha Rao',
  candidateCode: 'CAN-001',
  requirementId: 'requirement-1',
  requirement: 'Backend Engineer',
  requirementCode: 'REQ-001',
  client: 'Acme India',
  recruiterId: 'recruiter-1',
  vendorId: null,
  source: 'Direct',
  stage: 'Screening',
  history: [],
}
const page = (overrides = {}) => ({
  rows: [row],
  total: 1,
  page: 1,
  pageSize: 25,
  projectionReady: false,
  source: 'workspace_compatibility',
  ...overrides,
})

test('builds a same-origin submissions request without a tenant selector', () => {
  const request = buildSubmissionRegistryRequest({ query: ' Asha ', stage: 'Screening', source: 'Direct', page: 2, pageSize: 25 })
  const url = new URL(request.url, 'https://recruitos.test')
  assert.equal(url.pathname, '/api/workspace')
  assert.equal(url.searchParams.get('view'), 'submissions')
  assert.equal(url.searchParams.get('q'), 'Asha')
  assert.equal(url.searchParams.get('stage'), 'Screening')
  assert.equal(url.searchParams.get('source'), 'Direct')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.searchParams.has('tenantId'), false)
  assert.equal(request.init.credentials, 'same-origin')
})

test('adds ownership and date filters without sending empty values', () => {
  const request = buildSubmissionRegistryRequest({ recruiterId: 'rec-1', vendorId: 'ven-1', dateFrom: '2026-11-01', dateTo: '2026-11-28' })
  const url = new URL(request.url, 'https://recruitos.test')
  assert.equal(url.searchParams.get('recruiterId'), 'rec-1')
  assert.equal(url.searchParams.get('vendorId'), 'ven-1')
  assert.equal(url.searchParams.get('dateFrom'), '2026-11-01')
  assert.equal(url.searchParams.get('dateTo'), '2026-11-28')
  assert.equal(url.searchParams.has('source'), false)
})

test('rejects invalid stage, page, page size, search and ownership filters', () => {
  assert.throws(() => buildSubmissionRegistryRequest({ stage: 'Hired' }))
  assert.throws(() => buildSubmissionRegistryRequest({ page: 0 }))
  assert.throws(() => buildSubmissionRegistryRequest({ pageSize: 51 }))
  assert.throws(() => buildSubmissionRegistryRequest({ query: 'x'.repeat(121) }))
  assert.throws(() => buildSubmissionRegistryRequest({ vendorId: 'x'.repeat(129) }))
  assert.throws(() => buildSubmissionRegistryRequest({ page: 10001, pageSize: 50 }))
})

test('validates calendar dates and date ordering', () => {
  assert.throws(() => buildSubmissionRegistryRequest({ dateFrom: '2026-02-30' }))
  assert.throws(() => buildSubmissionRegistryRequest({ dateFrom: '2026-11-20', dateTo: '2026-11-19' }))
})

test('accepts a complete compatibility page without claiming relational readiness', () => {
  const result = normalizeSubmissionRegistryApiPage(page(), { page: 1, pageSize: 25 })
  assert.equal(result.projectionReady, false)
  assert.equal(result.source, 'workspace_compatibility')
  assert.equal(result.rows[0].candidate, 'Asha Rao')
})

test('rejects incomplete pages, duplicate IDs and invalid workflow rows', () => {
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ rows: [] , total: 1 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ rows: [row, { ...row }] , total: 2 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ rows: [{ ...row, stage: 'Hired' }] }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ rows: [{ ...row, history: null }] }), { page: 1, pageSize: 25 }))
})

test('rejects malformed pagination metadata and unknown source markers', () => {
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ page: 2 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ source: '' }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeSubmissionRegistryApiPage(page({ total: 30, rows: [] }), { page: 1, pageSize: 25 }))
})

test('fetches with same-origin credentials, no tenant selector and validates the response', async () => {
  let captured
  const result = await fetchSubmissionRegistryPage(
    { query: 'Asha', page: 1, pageSize: 25 },
    async (url, init) => {
      captured = { url, init }
      return { ok: true, async json() { return page() } }
    },
  )
  assert.equal(captured.init.method, 'GET')
  assert.equal(captured.init.credentials, 'same-origin')
  assert.equal(captured.init.cache, 'no-store')
  assert.equal(new URL(captured.url, 'https://recruitos.test').searchParams.has('tenantId'), false)
  assert.equal(result.rows[0].id, 'SUB-001')
})

test('surfaces 503 without falling back to the workspace snapshot', async () => {
  await assert.rejects(fetchSubmissionRegistryPage({}, async () => ({
    ok: false,
    status: 503,
    async json() { return { error: 'Submission registry is unavailable.', code: 'SUBMISSION_REGISTRY_READ_UNAVAILABLE' } },
  })), (error) => error.status === 503 && error.code === 'SUBMISSION_REGISTRY_READ_UNAVAILABLE')
})

test('rejects invalid JSON and network errors safely', async () => {
  await assert.rejects(fetchSubmissionRegistryPage({}, async () => ({ ok: true, async json() { throw new Error('invalid') } })))
  await assert.rejects(fetchSubmissionRegistryPage({}, async () => { throw new Error('offline') }), /could not be reached/)
})
