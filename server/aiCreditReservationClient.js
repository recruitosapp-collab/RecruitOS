import {
  normalizeAiCreditReservationInput,
  normalizeAiCreditReservationResult,
  normalizeAiCreditSettlementResult,
} from '../worker-api/aiCreditReservation.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const DEFAULT_TTL_SECONDS = 900
const TASKS = new Set(['match', 'jd', 'cv', 'email'])
const ALLOWED_RESERVATION_KEYS = new Set(['month', 'task', 'generationId', 'actorId', 'ttlSeconds'])

function plainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function requiredUuid(value, name) {
  if (typeof value !== 'string' || !UUID.test(value) || value !== value.trim()) {
    throw new TypeError(name + ' must be a UUID.')
  }
  return value.toLowerCase()
}

function normalizeSnapshot(data) {
  if (!plainObject(data) || data.available !== true
    || !UUID.test(String(data.snapshotId || ''))
    || typeof data.planId !== 'string' || !data.planId.trim()
    || typeof data.planVersion !== 'string' || !data.planVersion.trim()
    || (data.includedCredits !== null && (!Number.isSafeInteger(data.includedCredits) || data.includedCredits < 0))
    || !Number.isSafeInteger(data.priorUsageCredits) || data.priorUsageCredits < 0
    || typeof data.enforcementEnabled !== 'boolean') {
    throw new Error('Durable AI entitlement snapshot is unavailable or invalid.')
  }
  return {
    snapshotId: String(data.snapshotId).toLowerCase(),
    planId: data.planId,
    planVersion: data.planVersion,
    includedCredits: data.includedCredits,
    priorUsageCredits: data.priorUsageCredits,
    enforcementEnabled: data.enforcementEnabled,
  }
}

/**
 * Tenant-pinned Node/Ollama reservation client. Entitlements are read from an
 * immutable database snapshot; callers cannot supply credit limits or tenant IDs.
 */
export function createAiCreditReservationClient({ tenantId, rpc } = {}) {
  const tenant = requiredUuid(tenantId, 'RecruitOS AI-credit tenant ID')
  if (typeof rpc !== 'function') throw new TypeError('RecruitOS AI-credit RPC client is unavailable.')

  async function call(name, payload) {
    let result
    try {
      result = await rpc(name, payload)
    } catch {
      throw new Error('RecruitOS AI-credit RPC is unavailable.')
    }
    if (!plainObject(result) || result.error) {
      const code = result?.error?.code ? ' (' + String(result.error.code).slice(0, 32) + ')' : ''
      throw new Error('RecruitOS AI-credit RPC failed' + code + '.')
    }
    return result.data
  }

  return Object.freeze({
    async reserve(input) {
      if (!plainObject(input) || Object.keys(input).some((key) => !ALLOWED_RESERVATION_KEYS.has(key))) {
        throw new TypeError('AI credit reservation input contains unsupported fields.')
      }
      const generationId = requiredUuid(input.generationId, 'AI generation ID')
      const actorId = requiredUuid(input.actorId, 'AI credit actor ID')
      const month = typeof input.month === 'string' ? input.month : ''
      const task = typeof input.task === 'string' ? input.task : ''
      const ttlSeconds = input.ttlSeconds ?? DEFAULT_TTL_SECONDS
      if (!MONTH.test(month) || month.slice(0, 4) === '0000' || !TASKS.has(task)
        || !Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 1800) {
        throw new TypeError('AI credit reservation month or TTL is invalid.')
      }

      const snapshotData = await call('recruitos_get_ai_credit_snapshot', {
        p_tenant_id: tenant,
        p_actor_id: actorId,
        p_generation_id: generationId,
        p_month: month,
      })
      const snapshot = normalizeSnapshot(snapshotData)
      const normalized = normalizeAiCreditReservationInput({
        month,
        task,
        generationId,
        snapshotId: snapshot.snapshotId,
        planId: snapshot.planId,
        planVersion: snapshot.planVersion,
        includedCredits: snapshot.includedCredits,
        priorUsageCredits: snapshot.priorUsageCredits,
        enforcementEnabled: snapshot.enforcementEnabled,
        actorId,
        ttlSeconds,
      })
      const data = await call('recruitos_ai_credit_reserve_versioned', {
        p_tenant_id: tenant,
        p_snapshot_id: normalized.snapshotId,
        p_task: normalized.task,
        p_generation_id: normalized.generationId,
        p_actor_id: normalized.actorId,
        p_ttl_seconds: normalized.ttlSeconds,
      })
      const result = normalizeAiCreditReservationResult(data)
      return {
        ...result,
        blocked: !result.allowed && !result.duplicate && result.reason === 'AI credits exhausted',
      }
    },

    async settle({ generationId, outcome } = {}) {
      const generation = requiredUuid(generationId, 'AI generation ID')
      if (!['success', 'failure'].includes(outcome)) throw new TypeError('AI credit settlement outcome is invalid.')
      const data = await call('recruitos_ai_credit_settle_versioned', {
        p_tenant_id: tenant,
        p_generation_id: generation,
        p_outcome: outcome,
      })
      return normalizeAiCreditSettlementResult(data)
    },
  })
}
