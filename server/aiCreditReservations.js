import {
  appendAiCreditLedgerEntry,
  createIncludedGrant,
  getAiCreditLedgerBalances,
  normalizeAiCreditLedger,
} from './aiCreditLedger.js'

const validMonth = (value) => typeof value === 'string'
  && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value)
  && value.slice(0, 4) !== '0000'

function validateInput({ ledger, month, task, generationId, credits, includedCredits, priorUsageCredits, at, idFactory, enforcementEnabled }) {
  if (!Array.isArray(ledger)) throw new TypeError('AI credit ledger must be an array.')
  if (!validMonth(month)) throw new TypeError('AI reservation month must be a valid YYYY-MM value.')
  if (typeof task !== 'string' || !task.trim() || task.trim().length > 50) throw new TypeError('AI reservation task is invalid.')
  if (typeof generationId !== 'string' || !generationId.trim() || generationId.length > 128) throw new TypeError('AI reservation generation ID is invalid.')
  if (!Number.isSafeInteger(credits) || credits < 1 || credits > 10_000) throw new TypeError('AI reservation credits must be a positive safe integer.')
  if (includedCredits !== null && (!Number.isSafeInteger(includedCredits) || includedCredits < 0)) {
    throw new TypeError('AI credit entitlement must be a non-negative safe integer or explicit null for unlimited.')
  }
  if (!Number.isSafeInteger(priorUsageCredits) || priorUsageCredits < 0) throw new TypeError('Prior AI usage must be a non-negative safe integer.')
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI reservation timestamp is invalid.')
  if (typeof idFactory !== 'function') throw new TypeError('AI reservation ID factory is required.')
  if (typeof enforcementEnabled !== 'boolean') throw new TypeError('AI credit enforcement flag must be boolean.')
}

function makeId(idFactory) {
  const id = idFactory()
  if (typeof id !== 'string' || !id.trim()) throw new TypeError('AI reservation ID factory returned an invalid ID.')
  return id
}

function reservationState(ledger, generationId) {
  const reservation = ledger.find((entry) => entry.type === 'reservation' && entry.idempotencyKey === 'ai-reservation:' + generationId)
  if (!reservation) return null
  const usage = ledger.find((entry) => entry.type === 'usage' && entry.idempotencyKey === 'ai-generation:' + generationId)
  const refund = ledger.find((entry) => entry.type === 'refund' && entry.idempotencyKey === 'ai-refund:' + generationId)
  const release = ledger.find((entry) => entry.type === 'reservation_release' && entry.idempotencyKey === 'ai-reservation-release:' + generationId)
  return {
    status: refund ? 'refunded' : usage ? 'settled' : release ? 'released' : 'reserved',
    reservation,
    usage: usage || null,
    refund: refund || null,
    release: release || null,
  }
}

function appendExpected(ledger, entry, expected) {
  const result = appendAiCreditLedgerEntry(ledger, entry)
  if (result.duplicate) {
    const same = result.entry.type === expected.type
      && result.entry.bucket === expected.bucket
      && result.entry.creditsDelta === expected.creditsDelta
      && result.entry.month === expected.month
      && result.entry.task === expected.task
      && result.entry.referenceId === expected.referenceId
    if (!same) throw new Error('AI credit idempotency key was reused with different reservation details.')
  }
  return result
}

export function createAiCreditReservation({
  ledger = [],
  month,
  task,
  generationId,
  credits = 1,
  includedCredits,
  priorUsageCredits = 0,
  enforcementEnabled = false,
  at = new Date(),
  idFactory,
}) {
  validateInput({ ledger, month, task, generationId, credits, includedCredits, priorUsageCredits, at, idFactory, enforcementEnabled })
  const normalized = normalizeAiCreditLedger(ledger)
  const reservationKey = 'ai-reservation:' + generationId
  const existing = normalized.find((entry) => entry.idempotencyKey === reservationKey)
  if (existing) {
    if (existing.creditsDelta !== -credits || existing.month !== month || existing.task !== task.trim()) {
      throw new Error('AI credit reservation idempotency key was reused with different request details.')
    }
    return { ledger: normalized, reservationEntry: existing, duplicate: true, state: reservationState(normalized, generationId) }
  }
  const priorUsage = normalized.find((entry) => entry.idempotencyKey === 'ai-generation:' + generationId)
  if (priorUsage) return { ledger: normalized, reservationEntry: null, duplicate: true, state: 'settled', usageEntry: priorUsage }
  const priorRefund = normalized.find((entry) => entry.idempotencyKey === 'ai-refund:' + generationId)
  if (priorRefund) return { ledger: normalized, reservationEntry: null, duplicate: true, state: 'refunded', refundEntry: priorRefund }

  let nextLedger = normalized
  const grantKey = 'included-grant:' + month
  let grant = nextLedger.find((entry) => entry.idempotencyKey === grantKey) || null
  if (includedCredits !== null && includedCredits > 0 && !grant) {
    grant = createIncludedGrant({
      month,
      credits: includedCredits,
      id: makeId(idFactory),
      idempotencyKey: grantKey,
      at,
    })
    nextLedger = appendAiCreditLedgerEntry(nextLedger, grant).ledger
    const includedLegacy = Math.min(priorUsageCredits, includedCredits)
    const legacyOverage = Math.max(0, priorUsageCredits - includedCredits)
    if (includedLegacy > 0) {
      nextLedger = appendAiCreditLedgerEntry(nextLedger, {
        id: makeId(idFactory), type: 'usage', bucket: 'included', creditsDelta: -includedLegacy,
        month, task: 'legacy', idempotencyKey: 'legacy-usage:' + month,
        reason: 'Migrated prior monthly usage', createdAt: at.toISOString(), expiresAt: grant.expiresAt,
      }).ledger
    }
    if (legacyOverage > 0) {
      nextLedger = appendAiCreditLedgerEntry(nextLedger, {
        id: makeId(idFactory), type: 'usage', bucket: 'unmetered', creditsDelta: -legacyOverage,
        month, task: 'legacy', idempotencyKey: 'legacy-overage:' + month,
        reason: 'Migrated prior usage beyond included credits', createdAt: at.toISOString(),
      }).ledger
    }
  }

  const includedBalance = getAiCreditLedgerBalances(nextLedger, { month, at }).availableByBucket.included
  if (enforcementEnabled && includedCredits !== null && includedBalance < credits) {
    return { ledger: nextLedger, blocked: true, reason: 'AI credits exhausted', availableCredits: Math.max(0, includedBalance) }
  }
  const bucket = includedCredits === null || includedBalance < credits ? 'unmetered' : 'included'
  grant = nextLedger.find((entry) => entry.idempotencyKey === grantKey) || null
  const reservationEntry = {
    id: makeId(idFactory),
    type: 'reservation',
    bucket,
    creditsDelta: -credits,
    month,
    task: task.trim(),
    idempotencyKey: reservationKey,
    referenceId: generationId,
    reason: 'Reserved AI credits before generation',
    createdAt: at.toISOString(),
    ...(bucket === 'included' && grant?.expiresAt ? { expiresAt: grant.expiresAt } : {}),
  }
  const appended = appendExpected(nextLedger, reservationEntry, reservationEntry)
  return { ledger: appended.ledger, reservationEntry: appended.entry, duplicate: appended.duplicate, blocked: false, state: 'reserved' }
}

export function getAiCreditReservationState(ledger = [], generationId) {
  if (typeof generationId !== 'string' || !generationId.trim()) throw new TypeError('AI reservation generation ID is invalid.')
  return reservationState(normalizeAiCreditLedger(ledger), generationId)
}

export function settleAiCreditReservation({ ledger = [], generationId, at = new Date(), idFactory }) {
  if (!Array.isArray(ledger)) throw new TypeError('AI credit ledger must be an array.')
  if (typeof generationId !== 'string' || !generationId.trim()) throw new TypeError('AI reservation generation ID is invalid.')
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI settlement timestamp is invalid.')
  if (typeof idFactory !== 'function') throw new TypeError('AI settlement ID factory is required.')
  const normalized = normalizeAiCreditLedger(ledger)
  const state = reservationState(normalized, generationId)
  if (!state) throw new Error('AI credit reservation was not found.')
  if (state.status === 'settled') return { ledger: normalized, usageEntry: state.usage, duplicate: true }
  if (state.status !== 'reserved') throw new Error('AI credit reservation is no longer active.')
  const { reservation } = state
  const release = {
    id: makeId(idFactory), type: 'reservation_release', bucket: reservation.bucket,
    creditsDelta: -reservation.creditsDelta, month: reservation.month, task: reservation.task,
    idempotencyKey: 'ai-reservation-release:' + generationId, referenceId: generationId,
    reason: 'Released reservation when settling successful AI generation', createdAt: at.toISOString(),
    ...(reservation.expiresAt ? { expiresAt: reservation.expiresAt } : {}),
  }
  let nextLedger = appendExpected(normalized, release, release).ledger
  const usageEntry = {
    id: makeId(idFactory), type: 'usage', bucket: reservation.bucket,
    creditsDelta: reservation.creditsDelta, month: reservation.month, task: reservation.task,
    idempotencyKey: 'ai-generation:' + generationId, referenceId: generationId,
    reason: 'Successful AI generation (reservation settled)', createdAt: at.toISOString(),
    ...(reservation.expiresAt ? { expiresAt: reservation.expiresAt } : {}),
  }
  const appended = appendExpected(nextLedger, usageEntry, usageEntry)
  return { ledger: appended.ledger, usageEntry: appended.entry, duplicate: appended.duplicate }
}

export function refundAiCreditReservation({ ledger = [], generationId, reason = 'AI generation failed', actorId = null, at = new Date(), idFactory }) {
  if (!Array.isArray(ledger)) throw new TypeError('AI credit ledger must be an array.')
  if (typeof generationId !== 'string' || !generationId.trim()) throw new TypeError('AI reservation generation ID is invalid.')
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 300) throw new TypeError('AI refund reason must be between 3 and 300 characters.')
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI refund timestamp is invalid.')
  if (typeof idFactory !== 'function') throw new TypeError('AI refund ID factory is required.')
  const normalized = normalizeAiCreditLedger(ledger)
  const state = reservationState(normalized, generationId)
  if (!state) throw new Error('AI credit reservation was not found.')
  if (state.status === 'refunded' || state.status === 'released') return { ledger: normalized, duplicate: true, status: state.status }
  const { reservation } = state
  let refundEntry
  if (state.status === 'settled') {
    refundEntry = {
      id: makeId(idFactory), type: 'refund', bucket: reservation.bucket,
      creditsDelta: -reservation.creditsDelta, month: reservation.month, task: reservation.task,
      idempotencyKey: 'ai-refund:' + generationId, referenceId: generationId,
      reason: reason.trim(), actorId: actorId || null, createdAt: at.toISOString(),
      ...(reservation.expiresAt ? { expiresAt: reservation.expiresAt } : {}),
    }
  } else {
    refundEntry = {
      id: makeId(idFactory), type: 'reservation_release', bucket: reservation.bucket,
      creditsDelta: -reservation.creditsDelta, month: reservation.month, task: reservation.task,
      idempotencyKey: 'ai-reservation-release:' + generationId, referenceId: generationId,
      reason: reason.trim(), actorId: actorId || null, createdAt: at.toISOString(),
      ...(reservation.expiresAt ? { expiresAt: reservation.expiresAt } : {}),
    }
  }
  const appended = appendExpected(normalized, refundEntry, refundEntry)
  return { ledger: appended.ledger, refundEntry: appended.entry, duplicate: appended.duplicate, status: state.status === 'settled' ? 'refunded' : 'released' }
}

export function reconcileAiCreditReservations(ledger = [], { at = new Date(), staleAfterMs = 15 * 60 * 1000 } = {}) {
  if (!Array.isArray(ledger)) throw new TypeError('AI credit ledger must be an array.')
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new TypeError('AI reconciliation timestamp is invalid.')
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs < 0) throw new TypeError('AI reservation stale threshold is invalid.')
  const normalized = normalizeAiCreditLedger(ledger)
  const reservations = normalized.filter((entry) => entry.type === 'reservation')
  const rows = reservations.map((reservation) => {
    const state = reservationState(normalized, reservation.referenceId || '')
    const createdAt = Date.parse(reservation.createdAt)
    const ageMs = Number.isFinite(createdAt) ? Math.max(0, at.getTime() - createdAt) : null
    return {
      generationId: reservation.referenceId || null,
      status: state?.status || 'unknown',
      bucket: reservation.bucket,
      credits: -reservation.creditsDelta,
      month: reservation.month,
      createdAt: reservation.createdAt || null,
      ageMs,
      stale: state?.status === 'reserved' && (ageMs === null || ageMs >= staleAfterMs),
    }
  })
  return {
    total: rows.length,
    reserved: rows.filter((row) => row.status === 'reserved').length,
    settled: rows.filter((row) => row.status === 'settled').length,
    released: rows.filter((row) => row.status === 'released').length,
    refunded: rows.filter((row) => row.status === 'refunded').length,
    staleReservations: rows.filter((row) => row.stale),
    reservations: rows,
  }
}
