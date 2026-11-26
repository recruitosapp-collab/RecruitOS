const ledgerEntryTypes = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration', 'reservation', 'reservation_release'])
const ledgerBuckets = new Set(['included', 'purchased', 'admin', 'unmetered'])
const validMonth = (value) => typeof value === 'string'
  && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value)
  && value.slice(0, 4) !== '0000'

export function normalizeAiCreditLedger(ledger = []) {
  if (!Array.isArray(ledger)) return []
  return ledger.filter((entry) => entry && typeof entry === 'object'
    && ledgerEntryTypes.has(entry.type) && ledgerBuckets.has(entry.bucket)
    && Number.isInteger(entry.creditsDelta) && entry.creditsDelta !== 0
    && typeof entry.id === 'string' && typeof entry.idempotencyKey === 'string')
}

export function assertAiCreditLedgerIntegrity(ledger = []) {
  if (!Array.isArray(ledger)) throw new TypeError('AI credit ledger must be an array.')
  const normalized = normalizeAiCreditLedger(ledger)
  if (normalized.length !== ledger.length) {
    throw new TypeError('AI credit ledger contains malformed entries; refusing to calculate or mutate balances.')
  }

  const idempotencyKeys = new Set()
  const bucketTotals = Object.fromEntries([...ledgerBuckets].map((bucket) => [bucket, 0]))
  let total = 0
  for (const entry of normalized) {
    if (!Number.isSafeInteger(entry.creditsDelta)) {
      throw new TypeError('AI credit ledger contains an unsafe credit amount.')
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()
      || typeof entry.idempotencyKey !== 'string' || !entry.idempotencyKey.trim()) {
      throw new TypeError('AI credit ledger contains a missing identifier.')
    }
    if (idempotencyKeys.has(entry.idempotencyKey)) {
      throw new TypeError('AI credit ledger contains duplicate idempotency keys.')
    }
    idempotencyKeys.add(entry.idempotencyKey)
    if (!validMonth(entry.month)) throw new TypeError('AI credit ledger contains an invalid calendar month.')
    if (typeof entry.createdAt !== 'string' || !Number.isFinite(Date.parse(entry.createdAt))) {
      throw new TypeError('AI credit ledger contains an invalid creation timestamp.')
    }
    if (entry.expiresAt !== undefined && entry.expiresAt !== null
      && (typeof entry.expiresAt !== 'string' || !Number.isFinite(Date.parse(entry.expiresAt)))) {
      throw new TypeError('AI credit ledger contains an invalid expiry timestamp.')
    }
    if (entry.task !== undefined && (typeof entry.task !== 'string' || !entry.task.trim() || entry.task.length > 50)) {
      throw new TypeError('AI credit ledger contains an invalid task name.')
    }
    if (entry.referenceId !== undefined && entry.referenceId !== null && typeof entry.referenceId !== 'string') {
      throw new TypeError('AI credit ledger contains an invalid reference ID.')
    }

    bucketTotals[entry.bucket] += entry.creditsDelta
    total += entry.creditsDelta
    if (!Number.isSafeInteger(bucketTotals[entry.bucket]) || !Number.isSafeInteger(total)) {
      throw new TypeError('AI credit ledger balance exceeds the supported safe integer range.')
    }
  }
  return normalized
}

export function appendAiCreditLedgerEntry(ledger = [], entry) {
  const normalized = assertAiCreditLedgerIntegrity(ledger)
  assertAiCreditLedgerIntegrity([entry])
  const duplicate = normalized.find((item) => item.idempotencyKey === entry.idempotencyKey)
  if (duplicate) return { ledger: normalized, entry: duplicate, duplicate: true }
  const nextLedger = assertAiCreditLedgerIntegrity([...normalized, { ...entry }])
  return { ledger: nextLedger, entry: nextLedger[nextLedger.length - 1], duplicate: false }
}

export function getAiCreditLedgerBalances(ledger = [], { month, at = new Date() } = {}) {
  const normalized = assertAiCreditLedgerIntegrity(ledger)
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI credit balance timestamp is invalid.')
  if (month !== undefined && month !== null && !validMonth(month)) throw new TypeError('AI credit balance month must be a valid YYYY-MM value.')
  const now = at.toISOString()
  const entries = normalized.filter((entry) => !entry.expiresAt || entry.expiresAt > now)
  const balanceByBucket = Object.fromEntries([...ledgerBuckets].map((bucket) => [bucket, 0]))
  const reservedByBucket = Object.fromEntries([...ledgerBuckets].map((bucket) => [bucket, 0]))
  for (const entry of entries) {
    balanceByBucket[entry.bucket] += entry.creditsDelta
    if (entry.type === 'reservation') reservedByBucket[entry.bucket] += Math.max(0, -entry.creditsDelta)
    if (entry.type === 'reservation_release') reservedByBucket[entry.bucket] -= Math.max(0, entry.creditsDelta)
    if (!Number.isSafeInteger(balanceByBucket[entry.bucket]) || !Number.isSafeInteger(reservedByBucket[entry.bucket])) {
      throw new TypeError('AI credit ledger balance exceeds the supported safe integer range.')
    }
  }
  for (const bucket of ledgerBuckets) reservedByBucket[bucket] = Math.max(0, reservedByBucket[bucket])
  const monthEntries = month ? entries.filter((entry) => entry.month === month) : entries
  let monthly = null
  if (month) {
    monthly = 0
    for (const entry of monthEntries) {
      monthly += entry.creditsDelta
      if (!Number.isSafeInteger(monthly)) throw new TypeError('AI monthly credit balance exceeds the supported safe integer range.')
    }
  }
  const total = Object.values(balanceByBucket).reduce((sum, value) => sum + value, 0)
  if (!Number.isSafeInteger(total)) throw new TypeError('AI credit ledger total exceeds the supported safe integer range.')
  return {
    total,
    balanceByBucket,
    availableByBucket: { ...balanceByBucket },
    reservedByBucket,
    monthly,
    entriesCount: normalized.length,
  }
}

export function createIncludedGrant({ month, credits, id, idempotencyKey, at = new Date() }) {
  if (!validMonth(month)) throw new TypeError('Included AI credit month must be a valid YYYY-MM value.')
  if (!Number.isInteger(credits) || credits < 0) throw new TypeError('Included AI credits must be a non-negative integer.')
  const [year, monthNumber] = month.split('-').map(Number)
  const expiresAt = new Date(Date.UTC(year, monthNumber, 1)).toISOString()
  return { id, type: 'included_grant', bucket: 'included', creditsDelta: credits, month, idempotencyKey,
    reason: 'Monthly plan included credits', createdAt: at.toISOString(), expiresAt }
}

export function createAiUsageLedgerEntries({ ledger = [], month, task, generationId, includedCredits, priorUsageCredits = 0, at = new Date(), idFactory }) {
  if (!validMonth(month)) throw new TypeError('AI usage month must be a valid YYYY-MM value.')
  if (typeof task !== 'string' || !task.trim() || task.trim().length > 50) throw new TypeError('AI usage task is invalid.')
  if (typeof generationId !== 'string' || !generationId.trim() || generationId.length > 128) throw new TypeError('AI usage generation ID is invalid.')
  if (!Number.isSafeInteger(priorUsageCredits) || priorUsageCredits < 0) throw new TypeError('Prior AI usage must be a non-negative safe integer.')
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI usage timestamp is invalid.')
  if (typeof idFactory !== 'function') throw new TypeError('AI usage ID factory is required.')
  if (includedCredits !== null && (!Number.isSafeInteger(includedCredits) || includedCredits < 0)) {
    throw new TypeError('Included AI credits must be a non-negative safe integer or explicit null for unlimited.')
  }
  let nextLedger = assertAiCreditLedgerIntegrity(ledger)
  const grantKey = 'included-grant:' + month
  const hasGrant = nextLedger.some((entry) => entry.idempotencyKey === grantKey)
  if (Number.isSafeInteger(includedCredits) && includedCredits > 0 && !hasGrant) {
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
  if (!Number.isSafeInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000) throw new TypeError('Adjustment must be a non-zero safe integer between -10,000 and 10,000.')
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI credit adjustment timestamp is invalid.')
  if (typeof id !== 'string' || !id.trim() || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new TypeError('AI credit adjustment identifiers are required.')
  }
  const cleanReason = String(reason || '').trim()
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Adjustment reason must be between 3 and 300 characters.')
  return { id, type: 'admin_adjustment', bucket: 'admin', creditsDelta, month: at.toISOString().slice(0, 7),
    idempotencyKey, reason: cleanReason, actorId: actorId || null, createdAt: at.toISOString() }
}
