const DEFAULT_PAGE_SIZE = 25
const MAX_PAGE_SIZE = 50
const MAX_OFFSET = 500000
const MAX_QUERY_LENGTH = 120
const MAX_SOURCE_LENGTH = 80
const MAX_ID_LENGTH = 128
const ALLOWED_STAGES = new Set(['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offer', 'Offered', 'Placed', 'Rejected', 'Withdrawn', 'Joined'])

function text(value) {
  return String(value ?? '').trim()
}

function validDate(value, label) {
  const candidate = text(value)
  if (!candidate) return ''
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(candidate)) throw new Error(label + ' must use YYYY-MM-DD.')
  const date = new Date(candidate + 'T00:00:00.000Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== candidate) throw new Error(label + ' is invalid.')
  return candidate
}

export function buildSubmissionRegistryRequest({
  query = '',
  stage = 'All',
  source = 'All',
  recruiterId = '',
  vendorId = '',
  dateFrom = '',
  dateTo = '',
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
} = {}) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new Error('Submission page is outside the allowed range.')
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) throw new Error('Submission page size is outside the allowed range.')
  if ((page - 1) * pageSize > MAX_OFFSET) throw new Error('Submission page is outside the allowed range.')

  const search = text(query)
  if (search.length > MAX_QUERY_LENGTH) throw new Error('Submission search text cannot exceed 120 characters.')

  const normalizedStage = text(stage)
  if (normalizedStage && normalizedStage !== 'All' && ![...ALLOWED_STAGES].some((value) => value.toLowerCase() === normalizedStage.toLowerCase())) {
    throw new Error('Submission stage filter is invalid.')
  }

  const normalizedSource = text(source)
  if (normalizedSource.length > MAX_SOURCE_LENGTH) throw new Error('Submission source filter is invalid.')
  const recruiter = text(recruiterId)
  const vendor = text(vendorId)
  if (recruiter.length > MAX_ID_LENGTH || vendor.length > MAX_ID_LENGTH) throw new Error('Submission ownership filter is invalid.')

  const from = validDate(dateFrom, 'Submission date-from')
  const to = validDate(dateTo, 'Submission date-to')
  if (from && to && from > to) throw new Error('Submission date-from cannot be later than date-to.')

  const params = new URLSearchParams({ view: 'submissions', page: String(page), pageSize: String(pageSize) })
  if (search) params.set('q', search)
  if (normalizedStage && normalizedStage !== 'All') params.set('stage', [...ALLOWED_STAGES].find((value) => value.toLowerCase() === normalizedStage.toLowerCase()))
  if (normalizedSource && normalizedSource !== 'All') params.set('source', normalizedSource)
  if (recruiter) params.set('recruiterId', recruiter)
  if (vendor) params.set('vendorId', vendor)
  if (from) params.set('dateFrom', from)
  if (to) params.set('dateTo', to)

  return {
    url: '/api/workspace?' + params.toString(),
    init: {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    },
  }
}

export function normalizeSubmissionRegistryApiPage(payload, expected) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || !Array.isArray(payload.rows)
    || !Number.isSafeInteger(payload.total) || payload.total < 0
    || payload.page !== expected.page
    || payload.pageSize !== expected.pageSize
    || typeof payload.projectionReady !== 'boolean'
    || typeof payload.source !== 'string' || !payload.source) {
    throw new Error('Submission registry returned an invalid page.')
  }

  const offset = (expected.page - 1) * expected.pageSize
  if (payload.rows.length > expected.pageSize
    || (payload.rows.length === 0 && offset < payload.total)
    || (payload.rows.length > 0 && payload.total < offset + payload.rows.length)) {
    throw new Error('Submission registry returned inconsistent pagination metadata.')
  }

  const ids = new Set()
  const rows = payload.rows.map((row) => {
    const id = text(row?.id)
    if (!row || typeof row !== 'object' || Array.isArray(row) || !id || ids.has(id)) {
      throw new Error('Submission registry returned a missing or duplicate submission ID.')
    }
    ids.add(id)
    if (!text(row.candidateId) || !text(row.candidate) || !text(row.requirementId) || !text(row.requirement)
      || !ALLOWED_STAGES.has(text(row.stage)) || !text(row.source) || !Array.isArray(row.history)) {
      throw new Error('Submission registry returned an incomplete workflow record.')
    }
    return { ...row, id }
  })

  return { ...payload, rows }
}

export async function fetchSubmissionRegistryPage(options, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Submission registry fetch is unavailable.')
  const request = buildSubmissionRegistryRequest(options)
  let response
  try {
    response = await fetchImpl(request.url, { ...request.init, signal: options.signal })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error('Submission registry could not be reached. Try again.')
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('Submission registry returned an invalid response.')
  }

  if (!response.ok) {
    const error = new Error(text(payload?.error) || 'Submission registry could not be loaded.')
    error.status = response.status
    error.code = text(payload?.code) || 'SUBMISSION_REGISTRY_READ_UNAVAILABLE'
    throw error
  }

  return normalizeSubmissionRegistryApiPage(payload, options)
}
