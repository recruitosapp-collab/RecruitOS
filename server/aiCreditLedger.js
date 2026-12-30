const ledgerEntryTypes = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'])
const ledgerBuckets = new Set(['included', 'purchased', 'admin', 'unmetered'])

export function normalizeAiCreditLedger(ledger = []) {
  if (!Array.isArray(ledger)) return []
  return ledger.filter((entry) => entry && typeof entry === 'object'
    && ledgerEntryTypes.has(entry.type) && ledgerBuckets.has(entry.bucket)
    && Number.isInteger(entry.creditsDelta) && entry.creditsDelta !== 0
    && typeof entry.id === 'string' && entry.id.trim() && typeof entry.idempotencyKey === 'string' && entry.idempotencyKey.trim())
}

export function appendAiCreditLedgerEntry(ledger = [], entry) {
  const normalized = normalizeAiCreditLedger(ledger)
  if (!entry || !ledgerEntryTypes.has(entry.type) || !ledgerBuckets.has(entry.bucket)
    || !Number.isInteger(entry.creditsDelta) || entry.creditsDelta === 0
    || typeof entry.id !== 'string' || !entry.id.trim()
    || typeof entry.idempotencyKey !== 'string' || !entry.idempotencyKey.trim()) throw new TypeError('Invalid AI credit ledger entry.')
  const duplicate = normalized.find((item) => item.idempotencyKey === entry.idempotencyKey)
  if (duplicate) {
    const identityFields = ['type', 'bucket', 'creditsDelta', 'month', 'task', 'referenceId', 'actorId', 'reason', 'expiresAt']
    const conflict = identityFields.some((field) => !Object.is(duplicate[field], entry[field]))
    return { ledger: normalized, entry: duplicate, duplicate: true, conflict }
  }
  return { ledger: [...normalized, { ...entry }], entry, duplicate: false }
}

export function getAiCreditLedgerBalances(ledger = [], { month, at = new Date() } = {}) {
  const normalized = normalizeAiCreditLedger(ledger)
  const now = at.toISOString()
  const entries = normalized.filter((entry) => !entry.expiresAt || entry.expiresAt > now)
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

function assertAiCreditMonth(month) {
  if (typeof month !== 'string' || !/^(\d{4})-(0[1-9]|1[0-2])$/.test(month)) {
    throw new TypeError('AI credit month must use the YYYY-MM format.')
  }
}

function assertAiCreditTimestamp(at) {
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) {
    throw new TypeError('AI credit timestamp must be a valid Date.')
  }
}

export function createIncludedGrant({ month, credits, id, idempotencyKey, at = new Date() }) {
  assertAiCreditMonth(month)
  assertAiCreditTimestamp(at)
  if (!Number.isInteger(credits) || credits <= 0) throw new TypeError('Included AI credits must be a positive integer.')
  if (typeof id !== 'string' || !id.trim() || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new TypeError('Included AI credit grant identity is required.')
  }
  const [year, monthNumber] = month.split('-').map(Number)
  const expiresAt = new Date(Date.UTC(year, monthNumber, 1)).toISOString()
  return { id, type: 'included_grant', bucket: 'included', creditsDelta: credits, month, idempotencyKey,
    reason: 'Monthly plan included credits', createdAt: at.toISOString(), expiresAt }
}

export function createAiUsageLedgerEntries({ ledger = [], month, task, generationId, includedCredits, priorUsageCredits = 0, at = new Date(), idFactory }) {
  assertAiCreditMonth(month)
  assertAiCreditTimestamp(at)
  if (typeof task !== 'string' || !task.trim()) throw new TypeError('AI credit task is required.')
  if (typeof generationId !== 'string' || !generationId.trim()) throw new TypeError('AI generation identity is required.')
  if (typeof idFactory !== 'function') throw new TypeError('AI credit ID factory is required.')
  if (includedCredits != null && (!Number.isInteger(includedCredits) || includedCredits < 0)) {
    throw new TypeError('Included AI credits must be a non-negative integer.')
  }
  let nextLedger = normalizeAiCreditLedger(ledger)
  const grantKey = 'included-grant:' + month
  const hasGrant = nextLedger.some((entry) => entry.idempotencyKey === grantKey)
  if (Number.isInteger(includedCredits) && includedCredits > 0 && !hasGrant) {
    const grant = createIncludedGrant({ month, credits: includedCredits, id: idFactory(), idempotencyKey: grantKey, at })
    nextLedger = appendAiCreditLedgerEntry(nextLedger, grant).ledger
    const legacyUsed = Math.max(0, Math.floor(Number(priorUsageCredits) || 0))
    const includedLegacy = Math.min(legacyUsed, includedCredits)
    if (includedLegacy > 0) {
      const legacy = { id: idFactory(), type: 'usage', bucket: 'included', creditsDelta: -includedLegacy, month, task: 'legacy', idempotencyKey: 'legacy-usage:' + month, reason: 'Migrated prior monthly usage', createdAt: at.toISOString(), expiresAt: grant.expiresAt }
      nextLedger = appendAiCreditLedgerEntry(nextLedger, legacy).ledger
    }
    const legacyOverage = Math.max(0, legacyUsed - includedCredits)
    if (legacyOverage > 0) {
      const legacy = { id: idFactory(), type: 'usage', bucket: 'unmetered', creditsDelta: -legacyOverage, month, task: 'legacy', idempotencyKey: 'legacy-overage:' + month, reason: 'Migrated prior usage beyond included credits', createdAt: at.toISOString() }
      nextLedger = appendAiCreditLedgerEntry(nextLedger, legacy).ledger
    }
  }
  const usageKey = 'ai-generation:' + generationId
  const existingUsage = nextLedger.find((entry) => entry.idempotencyKey === usageKey)
  if (existingUsage) return { ledger: nextLedger, usageEntry: existingUsage, duplicate: true }
  const balance = getAiCreditLedgerBalances(nextLedger, { month, at }).balanceByBucket.included
  const bucket = balance >= 1 ? 'included' : 'unmetered'
  const grant = nextLedger.find((entry) => entry.idempotencyKey === grantKey)
  const entry = { id: idFactory(), type: 'usage', bucket, creditsDelta: -1, month, task, idempotencyKey: usageKey, referenceId: generationId, reason: 'Successful local AI generation', createdAt: at.toISOString(), ...(bucket === 'included' && grant?.expiresAt ? { expiresAt: grant.expiresAt } : {}) }
  const appended = appendAiCreditLedgerEntry(nextLedger, entry)
  return { ledger: appended.ledger, usageEntry: appended.entry, duplicate: appended.duplicate }
}
export function createAiCreditAdjustment({ creditsDelta, reason, actorId, id, idempotencyKey, at = new Date() }) {
  assertAiCreditTimestamp(at)
  if (!Number.isInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000) throw new TypeError('Adjustment must be a non-zero integer between -10,000 and 10,000.')
  const cleanReason = String(reason || '').trim()
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Adjustment reason must be between 3 and 300 characters.')
  if (typeof actorId !== 'string' || !actorId.trim()) throw new TypeError('AI credit adjustment actor is required.')
  if (typeof id !== 'string' || !id.trim() || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new TypeError('AI credit adjustment identity is required.')
  }
  return { id, type: 'admin_adjustment', bucket: 'admin', creditsDelta, month: at.toISOString().slice(0, 7),
    idempotencyKey, reason: cleanReason, actorId, createdAt: at.toISOString() }
}
