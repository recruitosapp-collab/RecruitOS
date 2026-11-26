import { createPrivacyRequest, transitionPrivacyRequest } from './privacyRequests.js'

const BASE = '/api/privacy/requests'
const STATUSES = new Set(['received', 'awaiting_clarification', 'in_review', 'approved', 'rejected', 'cancelled', 'fulfilled'])
const CREATE_FIELDS = new Set([
  'id', 'subjectRef', 'requesterRef', 'requesterType', 'authorityEvidenceRef',
  'requestType', 'channel', 'requestedCategories', 'policyVersion',
  'privacyNoticeVersion', 'sourceReference', 'dueAt', 'reasonCode',
])
const COMMAND_FIELDS = new Set([
  'type', 'method', 'evidenceRef', 'reasonCode', 'expectedVersion',
])

function result(status, body) { return { status, body } }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) }
function integer(value, fallback, min, max, label) {
  if (value == null || value === '') return fallback
  if (!/^(0|[1-9]\d*)$/.test(String(value))) throw new Error(label + ' must be a whole number.')
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(label + ' is outside the allowed range.')
  return number
}
function onlyFields(value, allowed, label) {
  if (!object(value) || Object.keys(value).some((key) => !allowed.has(key))) {
    throw new Error(label + ' contains unsupported fields.')
  }
}
function sameCreateRequest(existing, proposed) {
  const fields = [
    'id', 'tenantId', 'subjectRef', 'requesterRef', 'requesterType',
    'authorityEvidenceRef', 'requestType', 'channel', 'policyVersion',
    'privacyNoticeVersion', 'sourceReference', 'reasonCode', 'dueAt', 'createdBy',
  ]
  return Boolean(existing && existing.id === proposed.id && fields.every((field) => {
    if (field === 'id') return existing[field] === proposed[field]
    return (existing[field] ?? null) === (proposed[field] ?? null)
  }) && JSON.stringify(existing.requestedCategories) === JSON.stringify(proposed.requestedCategories))
}

function apiActor(actor, tenant) {
  if (!actor || typeof actor.id !== 'string' || !actor.id) return null
  if (actor.isOwner !== true) return false
  return { id: actor.id, tenantId: tenant, roleId: actor.roleId || 'owner', isOwner: true, permissions: [] }
}

export function createPrivacyRequestApi({ repository = null, tenantId, now = () => new Date().toISOString() }) {
  const tenant = String(tenantId || '')
  if (!tenant) throw new Error('RecruitOS privacy API tenant is required.')

  return async function handlePrivacyRequestApi({ method, pathname, searchParams, body, actor }) {
    if (pathname !== BASE && !pathname.startsWith(BASE + '/')) return null
    const domainActor = apiActor(actor, tenant)
    if (!domainActor) return result(actor ? 403 : 401, { error: actor ? 'Only an active workspace owner can manage privacy requests.' : 'Sign in required.' })
    if (!repository) return result(503, { error: 'Durable privacy request storage is not configured. No request was accepted.' })

    try {
      if (method === 'GET' && pathname === BASE) {
        const status = searchParams?.get('status') || null
        if (status && !STATUSES.has(status)) return result(400, { error: 'Privacy request status filter is invalid.' })
        const limit = integer(searchParams?.get('limit'), 25, 1, 100, 'Limit')
        const offset = integer(searchParams?.get('offset'), 0, 0, 100000, 'Offset')
        const page = await repository.list({ status, limit, offset })
        return result(200, { requests: page.items, total: page.total, limit: page.limit, offset: page.offset })
      }

      if (method === 'POST' && pathname === BASE) {
        onlyFields(body, CREATE_FIELDS, 'Privacy request')
        const request = createPrivacyRequest({ ...body, tenantId: tenant }, domainActor, now())
        if (body.id) {
          const existing = await repository.get(request.id)
          if (existing) {
            if (!sameCreateRequest(existing, request)) return result(409, { error: 'Privacy request ID already exists with different request details.', code: 'PRIVACY_REQUEST_ID_CONFLICT' })
            return result(200, { request: existing, duplicate: true })
          }
        }
        let saved
        try {
          saved = await repository.create(request)
        } catch (error) {
          if (body.id) {
            const existing = await repository.get(request.id)
            if (existing) {
              if (sameCreateRequest(existing, request)) return result(200, { request: existing, duplicate: true })
              return result(409, { error: 'Privacy request ID already exists with different request details.', code: 'PRIVACY_REQUEST_ID_CONFLICT' })
            }
          }
          throw error
        }
        if (!saved.saved || saved.requestId !== request.id) return result(503, { error: 'Privacy request could not be durably saved.' })
        if (saved.duplicate && body.id) {
          const existing = await repository.get(request.id)
          if (existing && sameCreateRequest(existing, request)) return result(200, { request: existing, duplicate: true })
        }
        return result(saved.duplicate ? 200 : 201, { request: { ...request, version: saved.version }, duplicate: saved.duplicate })
      }

      const transitionMatch = pathname.match(/^\/api\/privacy\/requests\/([^/]+)\/transition$/)
      if (transitionMatch && method === 'POST') {
        if (object(body) && body.type === 'fulfill') {
          return result(409, { error: 'Fulfilment is disabled until encrypted delivery and separately approved execution are available.', code: 'PRIVACY_FULFILMENT_NOT_READY' })
        }
        onlyFields(body, COMMAND_FIELDS, 'Privacy transition')
        const requestId = decodeURIComponent(transitionMatch[1])
        const current = await repository.get(requestId)
        if (!current || current.tenantId !== tenant || current.id !== requestId) return result(404, { error: 'Privacy request not found.' })
        if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1 || body.expectedVersion !== current.version) {
          return result(409, { error: 'Privacy request changed. Refresh the request before applying another review action.', code: 'PRIVACY_VERSION_CONFLICT', version: current.version })
        }
        const command = { ...body }
        delete command.expectedVersion
        const next = transitionPrivacyRequest(current, command, domainActor, now())
        const saved = await repository.transition(current, next, current.version)
        if (!saved.saved) return result(409, { error: 'Privacy request changed. Refresh the request before applying another review action.', code: 'PRIVACY_VERSION_CONFLICT', version: saved.version })
        if (saved.requestId !== current.id) return result(503, { error: 'Privacy request persistence returned an unexpected result.' })
        return result(200, { request: { ...next, version: saved.version }, duplicate: saved.duplicate })
      }

      const detailMatch = pathname.match(/^\/api\/privacy\/requests\/([^/]+)$/)
      if (detailMatch && method === 'GET') {
        const requestId = decodeURIComponent(detailMatch[1])
        const request = await repository.get(requestId)
        if (!request || request.tenantId !== tenant || request.id !== requestId) return result(404, { error: 'Privacy request not found.' })
        return result(200, { request })
      }

      return result(405, { error: 'Method not allowed for this privacy request route.' })
    } catch (error) {
      const message = String(error?.message || '')
      if (error instanceof URIError || /required|invalid|unsupported|whole number|outside the allowed range|must be|cannot|only |belongs to another tenant|legal hold|identity must|verified requests|permission/i.test(message)) {
        return result(400, { error: message.slice(0, 240) })
      }
      return result(503, { error: 'Privacy request storage is unavailable. No further action was taken.' })
    }
  }
}
