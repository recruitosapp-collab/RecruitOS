const BASE = '/api/privacy/requests'

function assertId(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160) {
    throw new Error('A valid privacy request reference is required.')
  }
  return encodeURIComponent(value.trim())
}

async function call(path, { method = 'GET', body } = {}, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Fetch is unavailable in this browser.')
  const headers = { Accept: 'application/json' }
  const options = { method, credentials: 'same-origin', headers }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(body)
  }
  let response
  try {
    response = await fetchImpl(path, options)
  } catch {
    throw new Error('Could not reach the RecruitOS privacy API. Check the connection and try again.')
  }
  let payload = null
  try { payload = await response.json() } catch {}
  if (!response.ok) {
    const error = new Error(typeof payload?.error === 'string' ? payload.error : 'Privacy request could not be completed.')
    error.status = response.status
    error.code = typeof payload?.code === 'string' ? payload.code : null
    throw error
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('The privacy API returned an invalid response.')
  }
  return payload
}

export async function listPrivacyRequests({ status = null, limit = 25, offset = 0 } = {}, fetchImpl = globalThis.fetch) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('Page size must be between 1 and 100.')
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw new Error('Page offset is outside the allowed range.')
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (status && status !== 'all') query.set('status', status)
  const payload = await call(BASE + '?' + query.toString(), {}, fetchImpl)
  if (!Array.isArray(payload.requests) || !Number.isSafeInteger(payload.total) || payload.total < 0) {
    throw new Error('The privacy queue response is incomplete.')
  }
  return payload
}

export async function createPrivacyRequest(request, fetchImpl = globalThis.fetch) {
  const payload = await call(BASE, { method: 'POST', body: request }, fetchImpl)
  if (!payload.request || typeof payload.request.id !== 'string') throw new Error('The created privacy request was not returned.')
  return payload
}

export async function getPrivacyRequest(id, fetchImpl = globalThis.fetch) {
  const payload = await call(BASE + '/' + assertId(id), {}, fetchImpl)
  if (!payload.request || typeof payload.request.id !== 'string' || !Array.isArray(payload.request.events)) {
    throw new Error('The privacy request detail response is incomplete.')
  }
  return payload.request
}

export async function transitionPrivacyRequest(id, command, fetchImpl = globalThis.fetch) {
  if (!command || typeof command !== 'object' || !Number.isSafeInteger(command.expectedVersion) || command.expectedVersion < 1) {
    throw new Error('A current privacy request version is required for review actions.')
  }
  const payload = await call(BASE + '/' + assertId(id) + '/transition', { method: 'POST', body: command }, fetchImpl)
  if (!payload.request || payload.request.id !== id || !Number.isSafeInteger(payload.request.version)) {
    throw new Error('The updated privacy request was not returned.')
  }
  return payload
}
