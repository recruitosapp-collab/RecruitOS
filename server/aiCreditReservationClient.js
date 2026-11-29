const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/
const TASKS = new Set(['match', 'jd', 'cv', 'email'])
const STATUSES = new Set(['reserved', 'committed', 'released', 'expired'])
const BUCKETS = new Set(['included', 'purchased', 'admin', 'unmetered'])
const MAX_CREDITS = 1_000_000
const DEFAULT_TTL_SECONDS = 900

function plainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function boundedText(value, name, max = 128) {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()
    || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new TypeError(name + ' is invalid.')
  }
  return value
}

function safeCount(value, name, { nullable = false, min = 0, max = MAX_CREDITS } = {}) {
  if (nullable && value === null) return null
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new TypeError(name + ' must be a bounded safe integer' + (nullable ? ' or null.' : '.'))
  }
  return value
}

function normalizeCheck(value) {
  if (value == null) return null
  if (!plainObject(value)) throw new TypeError('AI credit reservation check is invalid.')
  return {
    limit: safeCount(value.limit, 'Credit limit', { nullable: true }),
    used: safeCount(value.used, 'Used credits', { nullable: true }),
    remaining: safeCount(value.remaining, 'Remaining credits', { nullable: true }),
  }
}

function normalizeReservationResult(data) {
  if (!plainObject(data) || typeof data.allowed !== 'boolean'
    || (data.duplicate !== undefined && typeof data.duplicate !== 'boolean')
    || (data.blocked !== undefined && typeof data.blocked !== 'boolean')) {
    throw new Error('AI credit reservation RPC returned an invalid result.')
  }
  const duplicate = data.duplicate === true
  const blocked = data.blocked === true
  const status = data.status == null ? null : String(data.status)
  if (status !== null && !STATUSES.has(status)) throw new Error('AI credit reservation RPC returned an unknown status.')
  const reservationId = data.reservationId == null ? null : String(data.reservationId)
  const bucket = data.bucket == null ? null : String(data.bucket)
  if (data.allowed) {
    if (duplicate || blocked || status !== 'reserved' || !UUID.test(reservationId || '') || !BUCKETS.has(bucket || '')) {
      throw new Error('Allowed AI credit reservation is missing its durable reservation.')
    }
  } else if (blocked) {
    if (duplicate) throw new Error('Blocked AI credit reservation cannot be marked duplicate.')
  } else if (duplicate) {
    if (!status) throw new Error('Duplicate AI credit reservation is missing its terminal status.')
  } else {
    throw new Error('AI credit reservation was neither allowed, blocked nor identified as a duplicate.')
  }
  return {
    allowed: data.allowed,
    blocked,
    duplicate,
    status,
    reservationId,
    bucket,
    reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null,
    check: normalizeCheck(data.check),
  }
}

function normalizeSettlementResult(data, outcome) {
  if (!plainObject(data) || typeof data.allowed !== 'boolean'
    || (data.duplicate !== undefined && typeof data.duplicate !== 'boolean')
    || !STATUSES.has(String(data.status || ''))) {
    throw new Error('AI credit settlement RPC returned an invalid result.')
  }
  const status = String(data.status)
  const duplicate = data.duplicate === true
  if (data.allowed && status !== (outcome === 'success' ? 'committed' : 'released')) {
    throw new Error('AI credit settlement RPC returned a conflicting terminal status.')
  }
  return {
    allowed: data.allowed,
    duplicate,
    status,
    reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null,
    entry: plainObject(data.entry) ? data.entry : null,
  }
}

/**
 * Tenant-pinned client for the durable legacy/Node AI reservation RPC pair.
 * The database RPCs serialize reservations and settlement under the shared
 * tenant ledger lock; callers cannot override the tenant ID.
 */
export function createAiCreditReservationClient({ tenantId, rpc } = {}) {
  const tenant = String(tenantId || '').trim().toLowerCase()
  if (!UUID.test(tenant)) throw new TypeError('RecruitOS AI-credit tenant ID must be a valid UUID.')
  if (typeof rpc !== 'function') throw new TypeError('RecruitOS AI-credit RPC client is unavailable.')

  async function call(name, payload) {
    let result
    try {
      result = await rpc(name, payload)
    } catch {
      throw new Error('RecruitOS AI-credit RPC is unavailable.')
    }
    if (!plainObject(result) || result.error) {
      throw new Error('RecruitOS AI-credit RPC failed' + (result?.error?.code ? ' (' + String(result.error.code).slice(0, 32) + ')' : '') + '.')
    }
    return result.data
  }

  return Object.freeze({
    async reserve(input) {
      if (!plainObject(input)) throw new TypeError('AI credit reservation input is invalid.')
      const month = boundedText(input.month, 'AI credit month', 7)
      const task = boundedText(input.task, 'AI credit task', 16)
      const generationId = boundedText(input.generationId, 'AI generation ID', 128)
      const includedCredits = safeCount(input.includedCredits, 'Included AI credits', { nullable: true })
      const priorUsageCredits = safeCount(input.priorUsageCredits ?? 0, 'Prior AI usage credits')
      const enforcementEnabled = input.enforcementEnabled
      const actorId = boundedText(input.actorId, 'AI credit actor ID', 128)
      if (!UUID.test(actorId)) throw new TypeError('AI credit actor ID must be a valid UUID.')
      const ttlSeconds = safeCount(input.ttlSeconds ?? DEFAULT_TTL_SECONDS, 'AI reservation TTL', { min: 60, max: 1800 })
      if (!MONTH.test(month) || month.slice(0, 4) === '0000' || !TASKS.has(task)) {
        throw new TypeError('AI credit reservation month or task is invalid.')
      }
      if (typeof enforcementEnabled !== 'boolean') throw new TypeError('AI credit enforcement flag must be boolean.')
      const data = await call('recruitos_ai_credit_reserve', {
        p_tenant_id: tenant,
        p_month: month,
        p_task: task,
        p_generation_id: generationId,
        p_included_credits: includedCredits,
        p_prior_usage_credits: priorUsageCredits,
        p_enforcement_enabled: enforcementEnabled,
        p_actor_id: actorId,
        p_ttl_seconds: ttlSeconds,
      })
      return normalizeReservationResult(data)
    },

    async settle({ generationId, outcome } = {}) {
      const generation = boundedText(generationId, 'AI generation ID', 128)
      if (!['success', 'failure'].includes(outcome)) throw new TypeError('AI credit settlement outcome is invalid.')
      const data = await call('recruitos_ai_credit_settle_reservation', {
        p_tenant_id: tenant,
        p_generation_id: generation,
        p_outcome: outcome,
      })
      return normalizeSettlementResult(data, outcome)
    },
  })
}
