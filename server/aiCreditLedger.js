const ledgerEntryTypes = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'])
const ledgerBuckets = new Set(['included', 'purchased', 'admin', 'unmetered'])
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/
const maxCreditDelta = 1_000_000

function validLedgerSemantics(type, bucket, creditsDelta) {
  if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > maxCreditDelta) return false
  if (type === 'included_grant') return bucket === 'included' && creditsDelta > 0
  if (type === 'purchase') return bucket === 'purchased' && creditsDelta > 0
  if (type === 'usage') return creditsDelta < 0
  if (type === 'expiration') return bucket !== 'unmetered' && creditsDelta < 0
  if (type === 'admin_adjustment') return bucket === 'admin'
  // A refund may restore credits or reverse an unused purchase; preserve its
  // signed direction while still requiring a bounded, non-zero safe integer.
  if (type === 'refund') return true
  return false
}

function boundedOptionalString(value, max) {
  return value == null || (typeof value === 'string' && value.length <= max)
}

function validDate(value) {
  return value == null || (typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value)))
}

function validLedgerEntry(entry) {
  return Boolean(entry && typeof entry === 'object' && !Array.isArray(entry)
    && ledgerEntryTypes.has(entry.type) && ledgerBuckets.has(entry.bucket)
    && validLedgerSemantics(entry.type, entry.bucket, entry.creditsDelta)
    && typeof entry.id === 'string' && entry.id.trim().length > 0 && entry.id.length <= 128
    && typeof entry.idempotencyKey === 'string' && entry.idempotencyKey.trim().length > 0 && entry.idempotencyKey.length <= 128
    && typeof entry.month === 'string' && monthPattern.test(entry.month)
    && boundedOptionalString(entry.task, 80)
    && boundedOptionalString(entry.referenceId, 128)
    && boundedOptionalString(entry.reason, 300)
    && boundedOptionalString(entry.actorId, 128)
    && validDate(entry.createdAt)
    && validDate(entry.expiresAt))
}

export function normalizeAiCreditLedger(ledger = []) {
  if (!Array.isArray(ledger)) return []
  return ledger.filter(validLedgerEntry)
}

// Accounting paths must not turn a corrupt ledger into a smaller, apparently
// valid balance. Keep the tolerant normalizer for display/diagnostics, but
// require complete, unique history before calculating, appending or charging.
export function assertAiCreditLedgerIntegrity(ledger = []) {
  if (!Array.isArray(ledger)) throw new TypeError('AI credit ledger must be an array.')
  const normalized = normalizeAiCreditLedger(ledger)
  if (normalized.length !== ledger.length) {
    throw new TypeError('AI credit ledger contains invalid history; refusing accounting operation.')
  }
  const ids = new Set()
  const keys = new Set()
  for (const entry of normalized) {
    if (ids.has(entry.id) || keys.has(entry.idempotencyKey)) {
      throw new TypeError('AI credit ledger contains duplicate immutable identities.')
    }
    ids.add(entry.id)
    keys.add(entry.idempotencyKey)
  }
  return normalized
}

function sameImmutableEvent(left, right) {
  const fields = ['type', 'bucket', 'creditsDelta', 'month', 'task', 'referenceId', 'reason', 'actorId', 'expiresAt']
  return fields.every((field) => (left[field] ?? null) === (right[field] ?? null))
}

export function appendAiCreditLedgerEntry(ledger = [], entry) {
  const normalized = assertAiCreditLedgerIntegrity(ledger)
  const candidate = assertAiCreditLedgerIntegrity([entry])[0]
  const duplicate = normalized.find((item) => item.idempotencyKey === candidate.idempotencyKey)
  if (duplicate) {
    if (!sameImmutableEvent(duplicate, candidate)) {
      throw new TypeError('AI credit ledger idempotency key conflicts with immutable history.')
    }
    return { ledger: normalized, entry: duplicate, duplicate: true }
  }
  if (normalized.some((item) => item.id === candidate.id)) {
    throw new TypeError('AI credit ledger entry ID conflicts with immutable history.')
  }
  return { ledger: [...normalized, { ...candidate }], entry: candidate, duplicate: false }
}

export function getAiCreditLedgerBalances(ledger = [], { month, at = new Date() } = {}) {
  const normalized = assertAiCreditLedgerIntegrity(ledger)
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI credit balance timestamp is invalid.')
  if (month != null && (typeof month !== 'string' || !monthPattern.test(month))) throw new TypeError('AI credit balance month is invalid.')
  const now = at.getTime()
  const entries = normalized.filter((entry) => !entry.expiresAt || Date.parse(entry.expiresAt) > now)
  const balanceByBucket = Object.fromEntries([...ledgerBuckets].map((bucket) => [bucket, 0]))
  for (const entry of entries) balanceByBucket[entry.bucket] += entry.creditsDelta
  const monthEntries = month ? entries.filter((entry) => entry.month === month) : entries
  return {
    total: Object.values(balanceByBucket).reduce((sum, value) => sum + value, 0),
    balanceByBucket,
    monthly: month ? monthEntries.reduce((sum, entry) => sum + entry.creditsDelta, 0) : null,
    entriesCount: normalized.length,
  }
}

function monthExpiry(month) {
  if (typeof month !== 'string' || !monthPattern.test(month)) throw new TypeError('AI credit grant month is invalid.')
  const expiry = new Date(month + '-01T00:00:00.000Z')
  expiry.setUTCMonth(expiry.getUTCMonth() + 1)
  return expiry.toISOString()
}

export function createIncludedGrant({ month, credits, id, idempotencyKey, at = new Date() }) {
  if (!Number.isSafeInteger(credits) || credits < 1 || credits > maxCreditDelta) {
    throw new TypeError('Included AI credits must be a bounded positive integer.')
  }
  if (typeof id !== 'string' || !id.trim() || id.length > 128
    || typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128
    || !(at instanceof Date) || !Number.isFinite(at.getTime())) {
    throw new TypeError('Included AI credit grant identity or timestamp is invalid.')
  }
  const expiresAt = monthExpiry(month)
  return { id, type: 'included_grant', bucket: 'included', creditsDelta: credits, month, idempotencyKey,
    reason: 'Monthly plan included credits', createdAt: at.toISOString(), expiresAt }
}

export function createAiUsageLedgerEntries({ ledger = [], month, task, generationId, includedCredits = null, priorUsageCredits = 0, at = new Date(), idFactory }) {
  let nextLedger = assertAiCreditLedgerIntegrity(ledger)
  if (typeof month !== 'string' || !monthPattern.test(month)
    || typeof task !== 'string' || !['match', 'jd', 'cv', 'email'].includes(task)
    || typeof generationId !== 'string' || !generationId.trim() || generationId.length > 128
    || (includedCredits !== null && (!Number.isSafeInteger(includedCredits) || includedCredits < 0 || includedCredits > maxCreditDelta))
    || !Number.isSafeInteger(priorUsageCredits) || priorUsageCredits < 0 || priorUsageCredits > maxCreditDelta
    || !(at instanceof Date) || !Number.isFinite(at.getTime())
    || typeof idFactory !== 'function') {
    throw new TypeError('AI credit usage arguments are invalid.')
  }

  const grantKey = 'included-grant:' + month
  let grant = nextLedger.find((entry) => entry.idempotencyKey === grantKey)
  if (includedCredits === 0 && grant) {
    throw new TypeError('Monthly AI credit grant conflicts with the current entitlement snapshot.')
  }
  if (Number.isSafeInteger(includedCredits) && includedCredits > 0) {
    const expectedExpiry = monthExpiry(month)
    if (grant) {
      if (includedCredits === 0 || grant.type !== 'included_grant' || grant.bucket !== 'included'
        || grant.creditsDelta !== includedCredits || grant.month !== month || grant.expiresAt !== expectedExpiry) {
        throw new TypeError('Monthly AI credit grant conflicts with the current entitlement snapshot.')
      }
    } else {
      grant = createIncludedGrant({ month, credits: includedCredits, id: idFactory(), idempotencyKey: grantKey, at })
      nextLedger = appendAiCreditLedgerEntry(nextLedger, grant).ledger
      const legacyUsed = priorUsageCredits
      const includedLegacy = Math.min(legacyUsed, includedCredits)
      if (includedLegacy > 0) {
        const legacy = { id: idFactory(), type: 'usage', bucket: 'included', creditsDelta: -includedLegacy, month, task: 'legacy', idempotencyKey: 'legacy-usage:' + month, reason: 'Migrated prior monthly usage', createdAt: at.toISOString(), expiresAt: grant.expiresAt }
        nextLedger = appendAiCreditLedgerEntry(nextLedger, legacy).ledger
      }
      const legacyOverage = Math.max(legacyUsed - includedCredits, 0)
      if (legacyOverage > 0) {
        const legacy = { id: idFactory(), type: 'usage', bucket: 'unmetered', creditsDelta: -legacyOverage, month, task: 'legacy', idempotencyKey: 'legacy-overage:' + month, reason: 'Migrated prior usage beyond included credits', createdAt: at.toISOString() }
        nextLedger = appendAiCreditLedgerEntry(nextLedger, legacy).ledger
      }
    }
  }

  const usageKey = 'ai-generation:' + generationId
  const existingUsage = nextLedger.find((entry) => entry.idempotencyKey === usageKey)
  if (existingUsage) {
    const expectedExpiry = existingUsage.bucket === 'included' ? grant?.expiresAt ?? null : null
    if (existingUsage.type !== 'usage' || !['included', 'unmetered'].includes(existingUsage.bucket)
      || existingUsage.creditsDelta !== -1 || existingUsage.month !== month
      || existingUsage.task !== task || existingUsage.referenceId !== generationId
      || (existingUsage.expiresAt ?? null) !== expectedExpiry) {
      throw new TypeError('AI generation idempotency key conflicts with immutable history.')
    }
    return { ledger: nextLedger, usageEntry: existingUsage, duplicate: true }
  }

  const balance = getAiCreditLedgerBalances(nextLedger, { month, at }).balanceByBucket.included
  const bucket = balance >= 1 ? 'included' : 'unmetered'
  const entry = { id: idFactory(), type: 'usage', bucket, creditsDelta: -1, month, task, idempotencyKey: usageKey, referenceId: generationId, reason: 'Successful local AI generation', createdAt: at.toISOString(), ...(bucket === 'included' && grant?.expiresAt ? { expiresAt: grant.expiresAt } : {}) }
  const appended = appendAiCreditLedgerEntry(nextLedger, entry)
  return { ledger: appended.ledger, usageEntry: appended.entry, duplicate: appended.duplicate }
}

export function createAiCreditAdjustment({ creditsDelta, reason, actorId, id, idempotencyKey, at = new Date() }) {
  if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000) throw new TypeError('Adjustment must be a non-zero safe integer between -10,000 and 10,000.')
  const cleanReason = String(reason || '').trim()
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Adjustment reason must be between 3 and 300 characters.')
  if (typeof id !== 'string' || !id.trim() || id.length > 128
    || typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128
    || (actorId != null && (typeof actorId !== 'string' || actorId.length > 128))
    || !(at instanceof Date) || !Number.isFinite(at.getTime())) {
    throw new TypeError('AI credit adjustment identity or timestamp is invalid.')
  }
  return { id, type: 'admin_adjustment', bucket: 'admin', creditsDelta, month: at.toISOString().slice(0, 7),
    idempotencyKey, reason: cleanReason, actorId: actorId || null, createdAt: at.toISOString() }
}
