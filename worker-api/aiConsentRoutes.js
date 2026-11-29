import { readRawBody } from './readBillingBody.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{8,128}$/
const VERSION = /^[A-Za-z0-9._:-]{1,64}$/
const EVIDENCE = /^[A-Za-z0-9._:-]{3,128}$/
const MAX_BODY_BYTES = 16_384
const FIELDS = new Set(['scope', 'subjectRef', 'action', 'consentVersion', 'evidenceRef', 'idempotencyKey', 'confirm'])

function json(body, status = 200) { return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } }) }
function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';')
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='))
  if (!item) return ''
  try { return decodeURIComponent(item.slice(name.length + 1)) } catch { return '' }
}
function originAllowed(request, url, required = false) {
  const origin = request.headers.get('origin')
  if (!origin) return !required
  try { return new URL(origin).origin === url.origin } catch { return false }
}
async function authenticateOwner(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session')
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) }
  const users = await stores.readStore('users')
  if (!Array.isArray(users)) return { response: json({ error: 'Worker authentication store is unavailable.' }, 503) }
  const session = await sessions.get(token)
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) }
  const actor = users.find((item) => item?.id === session.userId && item.active === true)
  if (!actor) { await sessions.revoke(token); return { response: json({ error: 'Sign in required.' }, 401) } }
  if (actor.isOwner !== true) return { response: json({ error: 'Only the workspace owner can manage external AI consent.' }, 403) }
  if (typeof actor.id !== 'string' || !actor.id.trim() || actor.id.length > 128) return { response: json({ error: 'Workspace user identity is invalid.' }, 503) }
  return { actor }
}
async function readJson(request) {
  const contentType = String(request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') return { error: 'Content-Type must be application/json.', status: 415 }
  const limited = await readRawBody(request, MAX_BODY_BYTES)
  if (limited.error) return limited
  if (!limited.bytes.byteLength) return { error: 'Request body is required.', status: 400 }
  let raw
  try { raw = new TextDecoder('utf-8', { fatal: true }).decode(limited.bytes) }
  catch { return { error: 'Request body is not valid UTF-8.', status: 400 } }
  try {
    const value = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value) ? { value } : { error: 'Request body must be a JSON object.', status: 400 }
  } catch { return { error: 'Invalid JSON.', status: 400 } }
}
async function sha256Hex(value, cryptoImpl) {
  if (!cryptoImpl?.subtle || typeof cryptoImpl.subtle.digest !== 'function') throw new Error('Cryptographic digest is unavailable.')
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('')
}

/** Owner-only management for explicit tenant/candidate external-AI consent. */
export async function handleAiConsentRoute(request, { sessions, stores, consent, cryptoImpl = globalThis.crypto, now = () => Date.now() } = {}) {
  const url = new URL(request.url)
  if (url.pathname !== '/api/ai/consent') return null
  if (!sessions || !stores || typeof consent?.readConsent !== 'function' || typeof consent?.setConsent !== 'function') return json({ error: 'Worker AI consent persistence is not configured.', code: 'AI_CONSENT_NOT_CONFIGURED' }, 503)
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405)
  if (!originAllowed(request, url, request.method === 'POST')) return json({ error: 'Origin is not allowed.' }, 403)
  let auth
  try { auth = await authenticateOwner(request, sessions, stores, now) }
  catch { return json({ error: 'AI consent authorization is unavailable.' }, 503) }
  if (auth.response) return auth.response
  if (request.method === 'GET') {
    const subjectRef = url.searchParams.get('subjectRef')
    if (subjectRef !== null && !UUID.test(subjectRef)) return json({ error: 'Candidate subject reference is invalid.' }, 400)
    try { return json({ ok: true, consent: await consent.readConsent({ actorId: auth.actor.id, subjectRef }) }) }
    catch { return json({ error: 'AI consent status could not be read.' }, 503) }
  }
  let parsed
  try { parsed = await readJson(request) } catch { return json({ error: 'AI consent request could not be read.' }, 400) }
  if (parsed.error) return json({ error: parsed.error }, parsed.status)
  const body = parsed.value
  if (Object.keys(body).some((key) => !FIELDS.has(key))) return json({ error: 'AI consent request contains unsupported fields.' }, 400)
  const scope = body.scope
  const subjectRef = body.subjectRef == null || body.subjectRef === '' ? null : String(body.subjectRef).trim().toLowerCase()
  const action = body.action
  const consentVersion = typeof body.consentVersion === 'string' ? body.consentVersion.trim() : ''
  const evidenceRef = typeof body.evidenceRef === 'string' ? body.evidenceRef.trim() : ''
  const bodyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
  const headerKey = String(request.headers.get('idempotency-key') || '').trim()
  const expectedConfirmation = action === 'grant' ? 'RECORD_AI_CONSENT' : 'WITHDRAW_AI_CONSENT'
  if (!['tenant', 'candidate'].includes(scope) || !['grant', 'withdraw'].includes(action)
    || (scope === 'tenant' && subjectRef !== null) || (scope === 'candidate' && (!subjectRef || !UUID.test(subjectRef)))
    || !VERSION.test(consentVersion) || !EVIDENCE.test(evidenceRef)
    || !IDEMPOTENCY.test(bodyKey) || !IDEMPOTENCY.test(headerKey) || bodyKey !== headerKey
    || body.confirm !== expectedConfirmation) return json({ error: 'AI consent action, scope, evidence, confirmation or idempotency key is invalid.' }, 400)
  try {
    const requestHash = await sha256Hex(JSON.stringify({ actorId: auth.actor.id, scope, subjectRef, action, consentVersion, evidenceRef }), cryptoImpl)
    const evidenceRefHash = await sha256Hex(evidenceRef, cryptoImpl)
    const result = await consent.setConsent({ actorId: auth.actor.id, scope, subjectRef, action, consentVersion, evidenceRef, evidenceRefHash, idempotencyKey: bodyKey, requestHash })
    return json({ ok: true, ...result })
  } catch { return json({ error: 'AI consent action could not be reconciled. Retry with the same idempotency key.' }, 503) }
}
