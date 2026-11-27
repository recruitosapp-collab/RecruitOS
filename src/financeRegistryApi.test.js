import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildFinanceRegistryRequest,
  fetchFinanceRegistryPage,
  normalizeFinanceRegistryApiPage,
} from './financeRegistryApi.js'

const invoice = { id: 'invoice-1', invoice: 'INV-001', amount: 1180, status: 'Sent' }
const page = (overrides = {}) => ({
  rows: [invoice],
  total: 1,
  page: 1,
  pageSize: 25,
  projectionReady: false,
  source: 'workspace_compatibility',
  ...overrides,
})

test('builds an invoice request with bounded search and no client tenant selector', () => {
  const request = buildFinanceRegistryRequest({ view: 'invoices', query: ' Northstar ', status: 'Sent', page: 2, pageSize: 25 })
  const url = new URL(request.url, 'https://recruitos.test')
  assert.equal(url.pathname, '/api/workspace')
  assert.equal(url.searchParams.get('view'), 'invoices')
  assert.equal(url.searchParams.get('q'), 'Northstar')
  assert.equal(url.searchParams.get('status'), 'Sent')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.searchParams.get('pageSize'), '25')
  assert.equal(url.searchParams.has('tenantId'), false)
  assert.equal(request.init.method, 'GET')
  assert.equal(request.init.credentials, 'same-origin')
})

test('builds a collections request without an unnecessary All status filter', () => {
  const request = buildFinanceRegistryRequest({ view: 'collections', status: 'All' })
  const url = new URL(request.url, 'https://recruitos.test')
  assert.equal(url.searchParams.get('view'), 'collections')
  assert.equal(url.searchParams.has('status'), false)
  assert.equal(url.searchParams.get('page'), '1')
})

test('rejects invalid views, pages, page sizes and excessive search text', () => {
  assert.throws(() => buildFinanceRegistryRequest({ view: 'payments' }))
  assert.throws(() => buildFinanceRegistryRequest({ view: 'invoices', page: 0 }))
  assert.throws(() => buildFinanceRegistryRequest({ view: 'invoices', pageSize: 51 }))
  assert.throws(() => buildFinanceRegistryRequest({ view: 'invoices', query: 'x'.repeat(121) }))
})

test('accepts a complete compatibility page without treating it as relational readiness', () => {
  const result = normalizeFinanceRegistryApiPage(page(), { page: 1, pageSize: 25 })
  assert.equal(result.projectionReady, false)
  assert.equal(result.source, 'workspace_compatibility')
  assert.equal(result.rows[0].invoice, 'INV-001')
})

test('rejects duplicate IDs and malformed pagination metadata', () => {
  assert.throws(() => normalizeFinanceRegistryApiPage(page({ rows: [invoice, { ...invoice }] }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeFinanceRegistryApiPage(page({ page: 2 }), { page: 1, pageSize: 25 }))
  assert.throws(() => normalizeFinanceRegistryApiPage(page({ total: 30, rows: [] }), { page: 1, pageSize: 25 }))
})

test('fetches with same-origin credentials and validates the returned page', async () => {
  let captured
  const result = await fetchFinanceRegistryPage(
    { view: 'invoices', query: 'Northstar', page: 1, pageSize: 25 },
    async (url, init) => {
      captured = { url, init }
      return { ok: true, async json() { return page() } }
    },
  )
  assert.equal(captured.init.credentials, 'same-origin')
  assert.equal(captured.init.method, 'GET')
  assert.equal(new URL(captured.url, 'https://recruitos.test').searchParams.get('q'), 'Northstar')
  assert.equal(result.rows[0].id, 'invoice-1')
})

test('surfaces safe server errors without falling back to the workspace snapshot', async () => {
  await assert.rejects(
    fetchFinanceRegistryPage({ view: 'collections' }, async () => ({
      ok: false,
      status: 503,
      async json() { return { error: 'Finance registry is unavailable.', code: 'FINANCE_REGISTRY_READ_UNAVAILABLE' } },
    })),
    (error) => error.status === 503 && error.code === 'FINANCE_REGISTRY_READ_UNAVAILABLE',
  )
})

test('rejects invalid JSON and duplicate response IDs', async () => {
  await assert.rejects(fetchFinanceRegistryPage({ view: 'invoices' }, async () => ({ ok: true, async json() { throw new Error('bad json') } })))
  await assert.rejects(fetchFinanceRegistryPage({ view: 'invoices' }, async () => ({
    ok: true,
    async json() { return page({ rows: [invoice, { ...invoice }] }) },
  })))
})
