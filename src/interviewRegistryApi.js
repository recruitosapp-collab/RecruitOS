const DEFAULT_PAGE_SIZE = 25
const MAX_PAGE_SIZE = 50
const MAX_OFFSET = 500_000
const MAX_PAGE = 10_000
const MAX_QUERY_LENGTH = 120
const MAX_ID_LENGTH = 128
const MAX_INTERVIEWER_LENGTH = 120
const ALLOWED_STATUSES = new Set(['Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled'])
const ALLOWED_OUTCOMES = new Set(['Positive', 'Hold', 'Negative', 'Reschedule'])
const ALLOWED_TYPES = new Set(['Video', 'Phone', 'In-person'])

const text = (value) => String(value ?? '').trim()

function canonicalDate(value, label) {
  const candidate = text(value)
  if (!candidate) return ''
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(candidate)) throw new Error(label + ' must use YYYY-MM-DD.')
  const date = new Date(candidate + 'T00:00:00.000Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== candidate) {
    throw new Error(label + ' is not a valid calendar date.')
  }
  return candidate
}

function enumFilter(value, allowed, label) {
  const candidate = text(value)
  if (!candidate || candidate.toLowerCase() === 'all') return ''
  const canonical = [...allowed].find((item) => item.toLowerCase() === candidate.toLowerCase())
  if (!canonical) throw new Error(label + ' filter is invalid.')
  return canonical
}

function canonicalEnum(value, allowed, label, required = false) {
  const candidate = text(value)
  if (!candidate && !required) return ''
  const canonical = [...allowed].find((item) => item.toLowerCase() === candidate.toLowerCase())
  if (!canonical) throw new Error('Interview registry returned an invalid ' + label + '.')
  return canonical
}

export function buildInterviewRegistryRequest({
  query = '',
  status = 'All',
  outcome = 'All',
  type = 'All',
  candidateId = '',
  requirementId = '',
  interviewer = '',
  dateFrom = '',
  dateTo = '',
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
} = {}) {
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGE) throw new Error('Interview page is outside the allowed range.')
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) throw new Error('Interview page size is outside the allowed range.')
  if ((page - 1) * pageSize > MAX_OFFSET) throw new Error('Interview page is outside the allowed range.')

  const search = text(query)
  const candidate = text(candidateId)
  const requirement = text(requirementId)
  const interviewerName = text(interviewer)
  if (search.length > MAX_QUERY_LENGTH) throw new Error('Interview search text cannot exceed 120 characters.')
  if (candidate.length > MAX_ID_LENGTH || requirement.length > MAX_ID_LENGTH) throw new Error('Interview relationship filter is invalid.')
  if (interviewerName.length > MAX_INTERVIEWER_LENGTH) throw new Error('Interviewer filter cannot exceed 120 characters.')

  const normalizedStatus = enumFilter(status, ALLOWED_STATUSES, 'Interview status')
  const normalizedOutcome = enumFilter(outcome, ALLOWED_OUTCOMES, 'Interview outcome')
  const normalizedType = enumFilter(type, ALLOWED_TYPES, 'Interview type')
  const from = canonicalDate(dateFrom, 'Interview date-from')
  const to = canonicalDate(dateTo, 'Interview date-to')
  if (from && to && from > to) throw new Error('Interview date-from cannot be later than date-to.')

  const params = new URLSearchParams({ view: 'interviews', page: String(page), pageSize: String(pageSize) })
  if (search) params.set('q', search)
  if (normalizedStatus) params.set('status', normalizedStatus)
  if (normalizedOutcome) params.set('outcome', normalizedOutcome)
  if (normalizedType) params.set('type', normalizedType)
  if (candidate) params.set('candidateId', candidate)
  if (requirement) params.set('requirementId', requirement)
  if (interviewerName) params.set('interviewer', interviewerName)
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

export function normalizeInterviewRegistryApiPage(payload, expected) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
    || !Array.isArray(payload.rows)
    || !Number.isSafeInteger(payload.total) || payload.total < 0
    || payload.page !== expected.page
    || payload.pageSize !== expected.pageSize
    || typeof payload.projectionReady !== 'boolean'
    || typeof payload.source !== 'string' || !payload.source
    || (payload.projectionReady && payload.source !== 'relational')
    || (!payload.projectionReady && payload.source !== 'workspace_compatibility')) {
    throw new Error('Interview registry returned an invalid page.')
  }

  const offset = (expected.page - 1) * expected.pageSize
  if (payload.rows.length > expected.pageSize
    || (payload.rows.length === 0 && offset < payload.total)
    || (payload.rows.length > 0 && payload.total < offset + payload.rows.length)) {
    throw new Error('Interview registry returned inconsistent pagination metadata.')
  }

  const ids = new Set()
  const rows = payload.rows.map((row) => {
    const id = text(row?.id)
    const status = canonicalEnum(row?.status, ALLOWED_STATUSES, 'status', true)
    const date = canonicalDate(row?.date, 'Interview date')
    const time = text(row?.time)
    const candidate = text(row?.candidate)
    const candidateRecordId = text(row?.candidateId)
    const type = canonicalEnum(row?.type, ALLOWED_TYPES, 'type')
    const outcome = canonicalEnum(row?.outcome, ALLOWED_OUTCOMES, 'outcome')
    const history = row?.history

    if (!row || typeof row !== 'object' || Array.isArray(row) || !id || ids.has(id)
      || !status || !date || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(time)
      || !candidate || !Array.isArray(history) || history.length > 20
      ) {
      throw new Error('Interview registry returned an incomplete or duplicate interview record.')
    }
    if (payload.projectionReady) {
      const duration = Number(row.durationMinutes)
      if (!candidateRecordId || !ALLOWED_TYPES.has(type)
        || typeof row.timeZone !== 'string' || !text(row.timeZone)
        || !Number.isInteger(duration) || duration < 15 || duration > 480 || duration % 5 !== 0) {
        throw new Error('Interview registry returned an invalid relational interview record.')
      }
      const historyIds = new Set()
      for (const event of history) {
        const eventId = text(event?.id)
        if (!eventId || historyIds.has(eventId) || !text(event?.action)
          || !text(event?.actorId) || !text(event?.at) || !Number.isFinite(Date.parse(event.at))) {
          throw new Error('Interview registry returned invalid relational history.')
        }
        historyIds.add(eventId)
      }
    }
    ids.add(id)
    return {
      ...row,
      id,
      candidateId: candidateRecordId,
      status,
      date,
      time,
      type,
      outcome,
      durationMinutes: Number(row.durationMinutes) || 60,
      timeZone: text(row.timeZone) || 'Asia/Kolkata',
      history,
    }
  })

  return { ...payload, rows }
}

async function responseError(response) {
  let payload = null
  try { payload = await response.json() } catch { /* non-JSON error response */ }
  const error = new Error(text(payload?.error) || 'Interview registry could not be loaded.')
  error.status = response.status
  error.code = text(payload?.code) || 'INTERVIEW_REGISTRY_READ_UNAVAILABLE'
  return error
}

export async function fetchInterviewRegistryPage(options, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Interview registry fetch is unavailable.')
  const request = buildInterviewRegistryRequest(options)
  let response
  try {
    response = await fetchImpl(request.url, { ...request.init, signal: options.signal })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error('Interview registry could not be reached. Try again.')
  }
  if (!response.ok) throw await responseError(response)

  let payload
  try { payload = await response.json() } catch {
    throw new Error('Interview registry returned an invalid response.')
  }
  return normalizeInterviewRegistryApiPage(payload, options)
}
