export function normalizeAiCreditUsageRpcResult(data, { month, task, generationId }) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('RecruitOS AI credit usage RPC returned an invalid result.')
  }

  if (data.blocked === true) {
    if (data.entry != null || data.duplicate === true) {
      throw new Error('RecruitOS AI credit usage RPC returned an inconsistent blocked result.')
    }
    return { duplicate: false, blocked: true, conflict: false, entry: null }
  }

  const entry = data.entry
  if (typeof data.duplicate !== 'boolean' || !entry || typeof entry !== 'object' || Array.isArray(entry)
    || typeof entry.id !== 'string' || entry.entry_type !== 'usage'
    || typeof entry.idempotency_key !== 'string') {
    throw new Error('RecruitOS AI credit usage RPC returned an invalid result.')
  }

  const expectedKey = 'ai-generation:' + generationId
  const identityMatches = entry.idempotency_key === expectedKey
    && entry.reference_id === generationId
    && entry.month === month
    && entry.task === task
    && entry.credits_delta === -1

  if (data.duplicate && !identityMatches) {
    return { duplicate: true, blocked: false, conflict: true, entry }
  }
  if (!identityMatches) {
    throw new Error('RecruitOS AI credit usage RPC returned an entry that does not match the request.')
  }

  return { duplicate: data.duplicate, blocked: false, conflict: false, entry }
}


export function isAiCreditUsageReplayConflict(entry, { month, task, generationId }) {
  if (!entry) return false
  const expectedKey = 'ai-generation:' + generationId
  return entry.type !== 'usage'
    || entry.idempotencyKey !== expectedKey
    || entry.referenceId !== generationId
    || entry.month !== month
    || entry.task !== task
    || entry.creditsDelta !== -1
}


export function resolveAiGenerationIdempotencyKey(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  if (typeof value !== 'string' || value.length > 128 || value.trim() !== value) return null
  return value
}
