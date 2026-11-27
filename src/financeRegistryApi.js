const PAGE_SIZE_DEFAULT = 25
const MAX_PAGE_SIZE = 50
const MAX_QUERY_LENGTH = 120

function text(value) {
  return String(value ?? '').trim()
}

export function buildFinanceRegistryRequest({ view, query = '', status = 'All', page = 1, pageSize = PAGE_SIZE_DEFAULT } = {}) {
  if (!['invoices', 'collections'].includes(view)) throw new Error('Finance register view is invalid.')
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Finance page must be a positive whole number.')
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) throw new Error('Finance page size is outside the allowed range.')
  const search = text(query)
  if (search.length > MAX_QUERY_LENGTH) throw new Error('Finance search text cannot exceed 120 characters.')
  const normalizedStatus = text(status)
  if (normalizedStatus.length > 64) throw new Error('Finance status filter is invalid.')

  const params = new URLSearchParams({ view, page: String(page), pageSize: String(pageSize) })
  if (search) params.set('q', search)
  if (normalizedStatus && normalizedStatus !== 'All') params.set('status', normalizedStatus)
  return {
    url: '/api/workspace?' + params.toString(),
    init: {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    },
  }
}

export function normalizeFinanceRegistryApiPage(payload, expected) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || !Array.isArray(payload.rows)
    || !Number.isSafeInteger(payload.total) || payload.total < 0
    || payload.page !== expected.page
    || payload.pageSize !== expected.pageSize
    || typeof payload.projectionReady !== 'boolean'
    || typeof payload.source !== 'string' || !payload.source) {
    throw new Error('Finance registry returned an invalid page.')
  }
  if (payload.rows.length > expected.pageSize
    || (payload.rows.length === 0 && (expected.page - 1) * expected.pageSize < payload.total)
    || (payload.rows.length > 0 && payload.total < (expected.page - 1) * expected.pageSize + payload.rows.length)) {
    throw new Error('Finance registry returned inconsistent pagination metadata.')
  }
  const ids = new Set()
  for (const row of payload.rows) {
    const id = text(row?.id)
    if (!row || typeof row !== 'object' || Array.isArray(row) || !id || ids.has(id)) {
      throw new Error('Finance registry returned a missing or duplicate record ID.')
    }
    ids.add(id)
  }
  return { ...payload, rows: payload.rows }
}

export async function fetchFinanceRegistryPage(options, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Finance registry fetch is unavailable.')
  const request = buildFinanceRegistryRequest(options)
  let response
  try {
    response = await fetchImpl(request.url, { ...request.init, signal: options.signal })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error('Finance registry could not be reached. Try again.')
  }
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('Finance registry returned an invalid response.')
  }
  if (!response.ok) {
    const error = new Error(text(payload?.error) || 'Finance registry could not be loaded.')
    error.status = response.status
    error.code = text(payload?.code) || 'FINANCE_REGISTRY_READ_UNAVAILABLE'
    throw error
  }
  return normalizeFinanceRegistryApiPage(payload, options)
}
