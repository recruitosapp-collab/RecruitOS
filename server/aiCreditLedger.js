const ledgerEntryTypes = new Set(['included_grant', 'usage', 'refund', 'purchase', 'admin_adjustment', 'expiration'])
const ledgerBuckets = new Set(['included', 'purchased', 'admin', 'unmetered'])

export function normalizeAiCreditLedger(ledger = []) {
  if (!Array.isArray(ledger)) return []
  return ledger.filter((entry) => entry && typeof entry === 'object'
    && ledgerEntryTypes.has(entry.type) && ledgerBuckets.has(entry.bucket)
    && Number.isInteger(entry.creditsDelta) && entry.creditsDelta !== 0
    && typeof entry.id === 'string' && typeof entry.idempotencyKey === 'string')
}

export function appendAiCreditLedgerEntry(ledger = [], entry) {
  const normalized = normalizeAiCreditLedger(ledger)
  if (!entry || !ledgerEntryTypes.has(entry.type) || !ledgerBuckets.has(entry.bucket)
    || !Number.isInteger(entry.creditsDelta) || entry.creditsDelta === 0
    || !entry.id || !entry.idempotencyKey) throw new TypeError('Invalid AI credit ledger entry.')
  const duplicate = normalized.find((item) => item.idempotencyKey === entry.idempotencyKey)
  if (duplicate) return { ledger: normalized, entry: duplicate, duplicate: true }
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

export function createIncludedGrant({ month, credits, id, idempotencyKey, at = new Date() }) {
  if (!Number.isInteger(credits) || credits < 0) throw new TypeError('Included AI credits must be a non-negative integer.')
  const [year, monthNumber] = month.split('-').map(Number)
  const expiresAt = new Date(Date.UTC(year, monthNumber, 1)).toISOString()
  return { id, type: 'included_grant', bucket: 'included', creditsDelta: credits, month, idempotencyKey,
    reason: 'Monthly plan included credits', createdAt: at.toISOString(), expiresAt }
}

export function createAiUsageLedgerEntries({ ledger = [], month, task, generationId, includedCredits, at = new Date(), idFactory }) {
  let nextLedger = normalizeAiCreditLedger(ledger)
  const grantKey = `included-grant:${month}`
  if (Number.isInteger(includedCredits) && includedCredits > 0 && !nextLedger.some((entry) => entry.idempotencyKey === grantKey)) {
    const grant = createIncludedGrant({ month, credits: includedCredits, id: idFactory(), idempotencyKey: grantKey, at })
    nextLedger = appendAiCreditLedgerEntry(nextLedger, grant).ledger
  }
  const usageKey = `ai-generation:${generationId}`
  const existingUsage = nextLedger.find((entry) => entry.idempotencyKey === usageKey)
  if (existingUsage) return { ledger: nextLedger, usageEntry: existingUsage, duplicate: true }
  const balance = getAiCreditLedgerBalances(nextLedger, { month, at }).balanceByBucket.included
  const bucket = balance >= 1 ? 'included' : 'unmetered'
  const entry = { id: idFactory(), type: 'usage', bucket, creditsDelta: -1, month, task, idempotencyKey: usageKey,
    referenceId: generationId, reason: 'Successful local AI generation', createdAt: at.toISOString() }
  const appended = appendAiCreditLedgerEntry(nextLedger, entry)
  return { ledger: appended.ledger, usageEntry: appended.entry, duplicate: appended.duplicate }
}

export function createAiCreditAdjustment({ creditsDelta, reason, actorId, id, idempotencyKey, at = new Date() }) {
  if (!Number.isInteger(creditsDelta) || creditsDelta === 0 || Math.abs(creditsDelta) > 10_000) throw new TypeError('Adjustment must be a non-zero integer between -10,000 and 10,000.')
  const cleanReason = String(reason || '').trim()
  if (cleanReason.length < 3 || cleanReason.length > 300) throw new TypeError('Adjustment reason must be between 3 and 300 characters.')
  return { id, type: 'admin_adjustment', bucket: 'admin', creditsDelta, month: at.toISOString().slice(0, 7),
    idempotencyKey, reason: cleanReason, actorId: actorId || null, createdAt: at.toISOString() }
}
