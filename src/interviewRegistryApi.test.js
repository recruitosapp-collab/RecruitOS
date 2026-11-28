import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import {
  buildInterviewRegistryRequest,
  fetchInterviewRegistryPage,
  normalizeInterviewRegistryApiPage,
} from './interviewRegistryApi.js'

const compatibilityRow = {
  id: 'INT-001',
  candidateId: 'candidate-1',
  candidate: 'Asha Rao',
  candidateCode: 'CAN-001',
  requirementId: 'requirement-1',
  client: 'Acme India',
  role: 'Backend Engineer',
  round: 'Technical',
  date: '2026-11-28',
  time: '10:30',
  type: 'Video',
  status: 'Scheduled',
  durationMinutes: 60,
  timeZone: 'Asia/Kolkata',
  history: [{ action: 'scheduled', at: '2026-11-27T10:00:00.000Z' }],
}
const compatibilityPage = (overrides = {}) => ({
  rows: [compatibilityRow],
  total: 1,
  page: 1,
  pageSize: 25,
  projectionReady: false,
  source: 'workspace_compatibility',
  ...overrides,
})
const relationalRow = {
  ...compatibilityRow,
  type: 'Video',
  history: [{ id: 'event-1', action: 'scheduled', actorId: 'user-1', actorName: 'Owner', at: '2026-11-27T10:00:00.000Z' }],
}

test('builds a same-origin interview request with all bounded filters and no tenant selector', () => {
  const request = buildInterviewRegistryRequest({
    query: ' Asha ', status: 'Scheduled', outcome: 'Positive', type: 'Video',
    candidateId: 'candidate-1', requirementId: 'requirement-1', interviewer: 'Ravi',
    dateFrom: '2026-11-01', dateTo: '2026-11-30', page: 2, pageSize: 25,
  })
  const url = new URL(request.url, 'https://recruitos.test')
  assert.equal(url.pathname, '/api/workspace')
  assert.equal(url.searchParams.get('view'), 'interviews')
  assert.equal(url.searchParams.get('q'), 'Asha')
  assert.equal(url.searchParams.get('status'), 'Scheduled')
  assert.equal(url.searchParams.get('outcome'), 'Positive')
  assert.equal(url.searchParams.get('type'), 'Video')
  assert.equal(url.searchParams.get('candidateId'), 'candidate-1')
  assert.equal(url.searchParams.get('requirementId'), 'requirement-1')
  assert.equal(url.searchParams.get('interviewer'), 'Ravi')
  assert.equal(url.searchParams.get('dateFrom'), '2026-11-01')
  assert.equal(url.searchParams.get('dateTo'), '2026-11-30')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.searchParams.get('pageSize'), '25')
  assert.equal(url.searchParams.has('tenantId'), false)
  assert.equal(request.init.credentials, 'same-origin')
  assert.equal(request.init.cache, 'no-store')
})

test('omits empty filters and normalizes All values', () => {
  const request = buildInterviewRegistryRequest({ status: 'All', outcome: 'All', type: 'All' })
  const url = new URL(request.url, 'https://recruitos.test')
  for (const key of ['q', 'status', 'outcome', 'type', 'candidateId', 'requirementId', 'interviewer', 'dateFrom', 'dateTo', 'tenantId']) {
    assert.equal(url.searchParams.has(key), false)
  }
})

test('rejects invalid enum, pagination, search and relationship filters', () => {
  assert.throws(() => buildInterviewRegistryRequest({ status: 'Hired' }))
  assert.throws(() => buildInterviewRegistryRequest({ outcome: 'Maybe' }))
  assert.throws(() => buildInterviewRegistryRequest({ type: 'Online' }))
  assert.throws(() => buildInterviewRegistryRequest({ page: 0 }))
  assert.throws(() => buildInterviewRegistryRequest({ page: 10001 }))
  assert.throws(() => buildInterviewRegistryRequest({ pageSize: 51 }))
  assert.doesNotThrow(() => buildInterviewRegistryRequest({ page: 10000, pageSize: 50 }))
  assert.throws(() => buildInterviewRegistryRequest({ query: 'x'.repeat(121) }))
  assert.throws(() => buildInterviewRegistryRequest({ candidateId: 'x'.repeat(129) }))
  assert.throws(() => buildInterviewRegistryRequest({ interviewer: 'x'.repeat(121) }))
})

test('validates canonical dates and date ordering', () => {
  assert.throws(() => buildInterviewRegistryRequest({ dateFrom: '2026-02-30' }))
  assert.throws(() => buildInterviewRegistryRequest({ dateTo: '28-11-2026' }))
  assert.throws(() => buildInterviewRegistryRequest({ dateFrom: '2026-11-20', dateTo: '2026-11-19' }))
})

test('normalizes complete compatibility pages and permits legacy history metadata', () => {
  const result = normalizeInterviewRegistryApiPage(compatibilityPage(), { page: 1, pageSize: 25 })
  assert.equal(result.projectionReady, false)
  assert.equal(result.source, 'workspace_compatibility')
  assert.equal(result.rows[0].id, 'INT-001')
  assert.equal(result.rows[0].history[0].action, 'scheduled')
})

test('applies documented legacy defaults only to compatibility rows', () => {
  const row = { ...compatibilityRow, durationMinutes: 0, timeZone: '', type: '' }
  const result = normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [row] }), { page: 1, pageSize: 25 })
  assert.equal(result.rows[0].durationMinutes, 60)
  assert.equal(result.rows[0].timeZone, 'Asia/Kolkata')
  assert.equal(result.rows[0].type, '')
})

test('normalizes legacy status, type and outcome casing to canonical labels', () => {
  const row = { ...compatibilityRow, status: 'scheduled', type: 'video', outcome: 'positive' }
  const result = normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [row] }), { page: 1, pageSize: 25 })
  assert.equal(result.rows[0].status, 'Scheduled')
  assert.equal(result.rows[0].type, 'Video')
  assert.equal(result.rows[0].outcome, 'Positive')
})

test('rejects duplicate IDs, incomplete rows and inconsistent pagination', () => {
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [compatibilityRow, compatibilityRow], total: 2 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [] }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [], total: 30 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ page: 2 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ source: 'relational' }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [{ ...compatibilityRow, date: '2026-02-30' }] }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage(compatibilityPage({ rows: [{ ...compatibilityRow, status: 'Hired' }] }), { page: 1, pageSize: 25 }))
})

test('requires complete normalized relationships and history for relational rows', () => {
  const payload = compatibilityPage({ rows: [relationalRow], projectionReady: true, source: 'relational' })
  assert.equal(normalizeInterviewRegistryApiPage(payload, { page: 1, pageSize: 25 }).projectionReady, true)
  assert.throws(() => normalizeInterviewRegistryApiPage({ ...payload, rows: [{ ...relationalRow, candidateId: '' }] }, { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage({ ...payload, rows: [{ ...relationalRow, durationMinutes: 61 }] }, { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeInterviewRegistryApiPage({ ...payload, rows: [{ ...relationalRow, history: [{ id: '', action: 'scheduled', actorId: 'user-1', at: '2026-11-27T10:00:00.000Z' }] }] }, { page: 1, pageSize: 25 }))
})

test('fetches an authenticated same-origin page and validates its response', async () => {
  let captured
  const result = await fetchInterviewRegistryPage({ query: 'Asha', page: 1, pageSize: 25 }, async (url, init) => {
    captured = { url, init }
    return { ok: true, async json() { return compatibilityPage() } }
  })
  assert.equal(captured.init.method, 'GET')
  assert.equal(captured.init.credentials, 'same-origin')
  assert.equal(captured.init.cache, 'no-store')
  assert.equal(new URL(captured.url, 'https://recruitos.test').searchParams.has('tenantId'), false)
  assert.equal(result.rows[0].candidate, 'Asha Rao')
})

test('surfaces API 503 without falling back to the workspace snapshot', async () => {
  await assert.rejects(fetchInterviewRegistryPage({}, async () => ({
    ok: false,
    status: 503,
    async json() { return { error: 'Interview registry unavailable.', code: 'INTERVIEW_REGISTRY_READ_UNAVAILABLE' } },
  })), (error) => error.status === 503 && error.code === 'INTERVIEW_REGISTRY_READ_UNAVAILABLE')
})

test('rejects invalid JSON and network failures safely', async () => {
  await assert.rejects(fetchInterviewRegistryPage({}, async () => ({ ok: true, async json() { throw new Error('invalid') } })), /invalid response/)
  await assert.rejects(fetchInterviewRegistryPage({}, async () => { throw new Error('offline') }), /could not be reached/)
})

test('rethrows an aborted request without replacing it with a network error', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(fetchInterviewRegistryPage({ signal: controller.signal }, async () => { throw new Error('aborted') }), /aborted/)
})

test('Interviews UI uses the default-off Worker registry with server filters and no silent fallback', async () => {
  const source = await readFile(new URL('./Interviews.jsx', import.meta.url), 'utf8')
  assert.match(source, /VITE_INTERVIEW_REGISTRY_SERVER_PAGINATION/)
  assert.match(source, /fetchInterviewRegistryPage/)
  assert.match(source, /AbortController/)
  assert.ok(source.includes('serverRegistryData?.rows'))
  assert.match(source, /serverRegistryError/)
  assert.ok(source.includes('serverRegistryEnabled ?'))
  assert.match(source, /Retry/)
})
