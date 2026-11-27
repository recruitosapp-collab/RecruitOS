// Provider-independent reference model for the durable PostgreSQL reservation contract.
// Test support only: this is not a production persistence adapter or a substitute for PostgreSQL tests.
export class AiCreditReservationReferenceModel {
  #tenants = new Map()
  #tails = new Map()

  constructor({ now = () => Date.now() } = {}) {
    if (typeof now !== 'function') throw new TypeError('A clock function is required.')
    this.now = now
  }

  #emptyState() {
    return { ledger: [], reservations: [] }
  }

  async #transaction(tenantId, operation) {
    if (typeof tenantId !== 'string' || !tenantId.trim() || tenantId.length > 128) {
      throw new TypeError('A tenant identifier is required.')
    }
    const tenant = tenantId.trim()
    const previous = this.#tails.get(tenant) || Promise.resolve()
    let release
    const gate = new Promise((resolve) => { release = resolve })
    const tail = previous.then(() => gate)
    this.#tails.set(tenant, tail)
    await previous

    const current = this.#tenants.get(tenant) || this.#emptyState()
    const draft = structuredClone(current)
    try {
      const result = await operation(draft, tenant)
      this.#tenants.set(tenant, draft)
      return result
    } finally {
      release()
      if (this.#tails.get(tenant) === tail) this.#tails.delete(tenant)
    }
  }

  async seedIncludedCredit(tenantId, credits, { idempotencyKey = 'grant:initial', expiresAt = null } = {}) {
    if (!Number.isSafeInteger(credits) || credits < 1 || credits > 1_000_000) throw new TypeError('Credit grant is invalid.')
    return this.#transaction(tenantId, (state) => {
      if (state.ledger.some((entry) => entry.idempotencyKey === idempotencyKey)) return false
      state.ledger.push({
        type: 'included_grant', bucket: 'included', creditsDelta: credits,
        idempotencyKey, expiresAt, createdAt: this.now(),
      })
      return true
    })
  }

  async reserve({ tenantId, generationId, month = '2026-11', task = 'cv', actorId = null, creditExpiresAt = null, ttlMs = 900_000, enforce = true }) {
    if (typeof generationId !== 'string' || !generationId.trim() || generationId.length > 128
      || !/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)
      || !['match', 'jd', 'cv', 'email'].includes(task)
      || (actorId !== null && (typeof actorId !== 'string' || actorId.length > 128))
      || (creditExpiresAt !== null && !Number.isFinite(Date.parse(creditExpiresAt)))
      || !Number.isSafeInteger(ttlMs) || ttlMs < 60_000 || ttlMs > 1_800_000
      || typeof enforce !== 'boolean') throw new TypeError('Reservation input is invalid.')

    return this.#transaction(tenantId, (state, tenant) => {
      const now = this.now()
      for (const reservation of state.reservations) {
        if (reservation.status === 'reserved' && reservation.expiresAt <= now) reservation.status = 'expired'
      }

      const usageKey = `ai-generation:${generationId}`
      if (state.ledger.some((entry) => entry.idempotencyKey === usageKey)) {
        return { allowed: false, duplicate: true, status: 'committed' }
      }
      const existing = state.reservations.find((entry) => entry.generationId === generationId)
      if (existing) return { allowed: false, duplicate: true, status: existing.status }

      const balance = state.ledger
        .filter((entry) => entry.bucket === 'included' && (entry.expiresAt == null || entry.expiresAt > now))
        .reduce((sum, entry) => sum + entry.creditsDelta, 0)
      const reserved = state.reservations
        .filter((entry) => entry.bucket === 'included' && entry.status === 'reserved' && entry.expiresAt > now)
        .reduce((sum, entry) => sum + entry.credits, 0)
      const available = balance - reserved
      if (enforce && available < 1) return { allowed: false, duplicate: false, blocked: true, status: 'blocked' }

      const bucket = available >= 1 ? 'included' : 'unmetered'
      const reservation = {
        id: `${tenant}:${generationId}`,
        tenantId: tenant,
        generationId,
        month,
        task,
        actorId,
        creditExpiresAt,
        bucket,
        credits: 1,
        status: 'reserved',
        expiresAt: now + ttlMs,
        ledgerEntryId: null,
      }
      state.reservations.push(reservation)
      return { allowed: true, duplicate: false, status: 'reserved', reservationId: reservation.id, bucket }
    })
  }

  async settle({ tenantId, generationId, outcome, faultAfterLedgerInsert = false, existingLedgerEntryForTest = null }) {
    if (typeof generationId !== 'string' || !generationId.trim() || generationId.length > 128
      || !['success', 'failure'].includes(outcome) || typeof faultAfterLedgerInsert !== 'boolean'
      || (existingLedgerEntryForTest !== null && (!existingLedgerEntryForTest || typeof existingLedgerEntryForTest !== 'object' || Array.isArray(existingLedgerEntryForTest)))) {
      throw new TypeError('Settlement input is invalid.')
    }
    return this.#transaction(tenantId, (state, tenant) => {
      const reservation = state.reservations.find((entry) => entry.generationId === generationId)
      if (!reservation) throw new Error('AI credit reservation was not found.')
      if (reservation.status !== 'reserved') {
        if ((reservation.status === 'committed' && outcome === 'success')
          || (reservation.status === 'released' && outcome === 'failure')) {
          return { allowed: true, duplicate: true, status: reservation.status }
        }
        return { allowed: false, duplicate: true, status: reservation.status }
      }
      const now = this.now()
      if (reservation.expiresAt <= now) {
        reservation.status = 'expired'
        return { allowed: false, duplicate: false, status: 'expired' }
      }
      if (outcome === 'failure') {
        reservation.status = 'released'
        return { allowed: true, duplicate: false, status: 'released' }
      }

      const usageKey = `ai-generation:${generationId}`
      if (existingLedgerEntryForTest) {
        const injected = structuredClone({
          id: `injected:${tenant}:${generationId}`,
          type: 'usage', bucket: reservation.bucket, creditsDelta: -reservation.credits,
          idempotencyKey: usageKey, referenceId: generationId, month: reservation.month,
          task: reservation.task, actorId: reservation.actorId, expiresAt: reservation.creditExpiresAt,
          ...existingLedgerEntryForTest,
        })
        if (!state.ledger.some((entry) => entry.idempotencyKey === usageKey)) state.ledger.push(injected)
      }
      const existing = state.ledger.find((entry) => entry.idempotencyKey === usageKey)
      if (existing) {
        if (existing.type !== 'usage' || existing.bucket !== reservation.bucket
          || existing.creditsDelta !== -reservation.credits || existing.referenceId !== generationId
          || existing.month !== reservation.month || existing.task !== reservation.task
          || existing.actorId !== reservation.actorId || existing.expiresAt !== reservation.creditExpiresAt) {
          throw new Error('Existing AI ledger entry conflicts with its reservation.')
        }
        reservation.ledgerEntryId = existing.id
      } else {
        const entry = {
          id: `ledger:${tenant}:${generationId}`,
          type: 'usage',
          bucket: reservation.bucket,
          creditsDelta: -reservation.credits,
          idempotencyKey: usageKey,
          referenceId: generationId,
          month: reservation.month,
          task: reservation.task,
          actorId: reservation.actorId,
          createdAt: now,
          expiresAt: reservation.creditExpiresAt,
        }
        state.ledger.push(entry)
        if (faultAfterLedgerInsert) throw new Error('Injected transaction failure after ledger insert.')
        reservation.ledgerEntryId = entry.id
      }
      reservation.status = 'committed'
      return { allowed: true, duplicate: false, status: 'committed', ledgerEntryId: reservation.ledgerEntryId }
    })
  }

  async exportBackupLedger(tenantId) {
    return this.#transaction(tenantId, (state) => {
      const now = this.now()
      if (state.reservations.some((entry) => entry.status === 'reserved' && entry.expiresAt > now)) {
        throw new Error('AI credit backup is blocked while active generation reservations exist.')
      }
      return structuredClone(state.ledger)
    })
  }

  async restoreBackupLedger(tenantId, entries) {
    if (!Array.isArray(entries) || entries.length > 10_000) throw new TypeError('Backup ledger is invalid.')
    return this.#transaction(tenantId, (state) => {
      const now = this.now()
      if (state.reservations.some((entry) => entry.status === 'reserved' && entry.expiresAt > now)) {
        throw new Error('AI credit restore is blocked while active generation reservations exist.')
      }
      const existingByKey = new Map(state.ledger.map((entry) => [entry.idempotencyKey, entry]))
      let imported = 0
      for (const incoming of entries) {
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)
          || typeof incoming.idempotencyKey !== 'string' || !incoming.idempotencyKey.trim()
          || !Number.isSafeInteger(incoming.creditsDelta) || incoming.creditsDelta === 0) {
          throw new TypeError('Backup ledger contains an invalid entry.')
        }
        const existing = existingByKey.get(incoming.idempotencyKey)
        if (existing) {
          const immutableFields = ['type', 'bucket', 'creditsDelta', 'month', 'task', 'referenceId', 'reason', 'actorId', 'createdAt', 'expiresAt']
          if (immutableFields.some((field) => field === 'createdAt'
            ? incoming.createdAt != null && existing.createdAt !== incoming.createdAt
            : (existing[field] ?? null) !== (incoming[field] ?? null))) {
            throw new Error('Backup ledger conflicts with existing immutable history.')
          }
          continue
        }
        const copy = structuredClone(incoming)
        state.ledger.push(copy)
        existingByKey.set(copy.idempotencyKey, copy)
        imported += 1
      }
      return { imported, skipped: entries.length - imported, reservationsRestored: 0 }
    })
  }

  async snapshot(tenantId) {
    return this.#transaction(tenantId, (state) => structuredClone(state))
  }
}
