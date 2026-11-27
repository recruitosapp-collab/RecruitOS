const TASKS = new Set(['match', 'jd', 'cv', 'email']);
const RESERVATION_STATUSES = new Set(['reserved', 'committed', 'released', 'expired']);
const SETTLEMENT_STATUSES = new Set(['committed', 'released', 'expired']);
const BUCKETS = new Set(['included', 'unmetered']);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeCount(value, name, { nullable = false, max = 1_000_000 } = {}) {
  if (nullable && value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new TypeError(name + ' must be a bounded non-negative integer' + (nullable ? ' or null.' : '.'));
  }
  return value;
}

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export const AI_CREDIT_RESERVATION_TTL_SECONDS = 900;

export function normalizeAiCreditReservationInput(input) {
  if (!plainObject(input)) throw new TypeError('AI credit reservation input is invalid.');
  const month = typeof input.month === 'string' ? input.month : '';
  const task = typeof input.task === 'string' ? input.task : '';
  const generationId = typeof input.generationId === 'string' ? input.generationId.trim().toLowerCase() : '';
  const includedCredits = safeCount(input.includedCredits, 'Included credits', { nullable: true });
  const priorUsageCredits = safeCount(input.priorUsageCredits ?? 0, 'Prior usage credits');
  const ttlSeconds = safeCount(input.ttlSeconds ?? AI_CREDIT_RESERVATION_TTL_SECONDS, 'Reservation TTL', { max: 1800 });
  const actorId = input.actorId == null ? null : String(input.actorId);
  const entitlementSnapshotId = typeof input.entitlementSnapshotId === 'string' ? input.entitlementSnapshotId.trim().toLowerCase() : '';
  const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
  const planVersion = typeof input.planVersion === 'string' ? input.planVersion.trim() : '';
  if (!MONTH.test(month) || !TASKS.has(task) || !generationId || generationId.length > 128) {
    throw new TypeError('AI credit reservation identity is invalid.');
  }
  if (!UUID.test(entitlementSnapshotId) || !planId || planId.length > 64 || !planVersion || planVersion.length > 128) {
    throw new TypeError('AI entitlement snapshot identity is invalid.');
  }
  if (typeof input.enforcementEnabled !== 'boolean'
    || (includedCredits !== null && input.enforcementEnabled !== true)
    || (includedCredits === null && input.enforcementEnabled !== false)) {
    throw new TypeError('AI credit enforcement must match the finite or unmetered entitlement snapshot.');
  }
  if (ttlSeconds < 60) throw new TypeError('AI credit reservation TTL must be between 60 and 1800 seconds.');
  if (actorId !== null && actorId.length > 128) throw new TypeError('AI credit actor reference is too long.');
  return {
    month, task, generationId, includedCredits, priorUsageCredits,
    enforcementEnabled: input.enforcementEnabled, actorId, ttlSeconds,
    entitlementSnapshotId, planId, planVersion,
  };
}

function normalizeCheck(value) {
  if (value == null) return null;
  if (!plainObject(value)) throw new TypeError('AI credit reservation check is invalid.');
  return {
    limit: safeCount(value.limit, 'Credit limit', { nullable: true }),
    used: safeCount(value.used, 'Used credits', { nullable: true }),
    remaining: safeCount(value.remaining, 'Remaining credits', { nullable: true }),
  };
}

export function normalizeAiCreditReservationResult(data) {
  if (!plainObject(data) || typeof data.allowed !== 'boolean') {
    throw new TypeError('AI credit reservation RPC returned an invalid result.');
  }
  const duplicate = data.duplicate === true;
  const status = data.status == null ? null : String(data.status);
  if (status !== null && !RESERVATION_STATUSES.has(status)) {
    throw new TypeError('AI credit reservation RPC returned an unknown status.');
  }
  const reservationId = data.reservationId == null ? null : String(data.reservationId);
  if (reservationId !== null && !UUID.test(reservationId)) {
    throw new TypeError('AI credit reservation RPC returned an invalid reservation ID.');
  }
  const bucket = data.bucket == null ? null : String(data.bucket);
  if (bucket !== null && !BUCKETS.has(bucket)) {
    throw new TypeError('AI credit reservation RPC returned an invalid credit bucket.');
  }
  if (data.allowed && (status !== 'reserved' || !reservationId || !bucket)) {
    throw new TypeError('Allowed AI credit reservation is missing its durable reservation.');
  }
  if (duplicate && status === null) {
    throw new TypeError('Duplicate AI credit reservation is missing its terminal/in-progress status.');
  }
  return {
    allowed: data.allowed, duplicate, status, reservationId, bucket,
    reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null,
    check: normalizeCheck(data.check),
  };
}

export function normalizeAiCreditSettlementResult(data) {
  if (!plainObject(data) || typeof data.allowed !== 'boolean'
    || !SETTLEMENT_STATUSES.has(String(data.status))) {
    throw new TypeError('AI credit settlement RPC returned an invalid result.');
  }
  return {
    allowed: data.allowed, duplicate: data.duplicate === true, status: String(data.status),
    reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null,
    entry: plainObject(data.entry) ? data.entry : null,
  };
}
