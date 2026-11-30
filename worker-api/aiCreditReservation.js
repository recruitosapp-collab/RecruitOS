const TASKS = new Set(['match', 'jd', 'cv', 'email']);
const STATUSES = new Set(['reserved', 'committed', 'released', 'expired']);
const BUCKETS = new Set(['included', 'purchased', 'admin', 'unmetered']);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const AI_CREDIT_RESERVATION_TTL_SECONDS = 900;
function plainObject(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function safeCount(value, name, { nullable = false, max = 1_000_000 } = {}) {
  if (nullable && value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new TypeError(name + ' must be a bounded non-negative integer' + (nullable ? ' or null.' : '.'));
  return value;
}
export function getAiUsageMonth(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new TypeError('AI usage date is invalid.');
  return date.toISOString().slice(0, 7);
}
export function normalizeAiCreditReservationInput(input) {
  if (!plainObject(input)) throw new TypeError('AI credit reservation input is invalid.');
  const month = typeof input.month === 'string' ? input.month : '';
  const task = typeof input.task === 'string' ? input.task : '';
  const generationId = typeof input.generationId === 'string' ? input.generationId.trim() : '';
  const snapshotId = typeof input.snapshotId === 'string' ? input.snapshotId.trim().toLowerCase() : '';
  const planId = typeof input.planId === 'string' ? input.planId.trim() : '';
  const planVersion = typeof input.planVersion === 'string' ? input.planVersion.trim() : '';
  const includedCredits = safeCount(input.includedCredits, 'Included credits', { nullable: true });
  const priorUsageCredits = safeCount(input.priorUsageCredits ?? 0, 'Prior usage credits');
  const ttlSeconds = safeCount(input.ttlSeconds ?? AI_CREDIT_RESERVATION_TTL_SECONDS, 'Reservation TTL', { max: 1800 });
  const actorId = input.actorId == null ? null : String(input.actorId);
  if (!MONTH.test(month) || !TASKS.has(task) || !UUID.test(generationId) || !UUID.test(snapshotId)
    || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(planId) || !/^[a-z0-9][a-z0-9:._-]{0,127}$/i.test(planVersion)) {
    throw new TypeError('AI credit reservation identity is invalid.');
  }
  if (typeof input.enforcementEnabled !== 'boolean') throw new TypeError('AI credit enforcement flag must be boolean.');
  if (ttlSeconds < 60) throw new TypeError('AI credit reservation TTL must be between 60 and 1800 seconds.');
  if (actorId !== null && (!actorId.trim() || actorId.length > 128)) throw new TypeError('AI credit actor reference is invalid.');
  return { month, task, generationId, snapshotId, planId, planVersion, includedCredits, priorUsageCredits, enforcementEnabled: input.enforcementEnabled, actorId, ttlSeconds };
}
function normalizeCheck(value) {
  if (value == null) return null;
  if (!plainObject(value)) throw new TypeError('AI credit reservation check is invalid.');
  return { limit: safeCount(value.limit, 'Credit limit', { nullable: true }), used: safeCount(value.used, 'Used credits', { nullable: true }), remaining: safeCount(value.remaining, 'Remaining credits', { nullable: true }) };
}
export function normalizeAiCreditReservationResult(data) {
  if (!plainObject(data) || typeof data.allowed !== 'boolean') throw new TypeError('AI credit reservation RPC returned an invalid result.');
  if (data.duplicate !== undefined && typeof data.duplicate !== 'boolean') throw new TypeError('AI credit reservation duplicate flag is invalid.');
  const duplicate = data.duplicate === true;
  const status = data.status == null ? null : String(data.status);
  if (status !== null && !STATUSES.has(status)) throw new TypeError('AI credit reservation RPC returned an unknown status.');
  const reservationId = data.reservationId == null ? null : String(data.reservationId);
  if (reservationId !== null && !UUID.test(reservationId)) throw new TypeError('AI credit reservation RPC returned an invalid reservation ID.');
  const bucket = data.bucket == null ? null : String(data.bucket);
  if (bucket !== null && !BUCKETS.has(bucket)) throw new TypeError('AI credit reservation RPC returned an invalid credit bucket.');
  if (data.allowed && (duplicate || status !== 'reserved' || !reservationId || !bucket)) throw new TypeError('Allowed AI credit reservation is missing its durable reservation.');
  if (duplicate && status === null) throw new TypeError('Duplicate AI credit reservation is missing its status.');
  return { allowed: data.allowed, duplicate, status, reservationId, bucket, reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null, check: normalizeCheck(data.check) };
}
export function normalizeAiCreditSettlementResult(data) {
  if (!plainObject(data) || typeof data.allowed !== 'boolean' || !STATUSES.has(String(data.status))) throw new TypeError('AI credit settlement RPC returned an invalid result.');
  return { allowed: data.allowed, duplicate: data.duplicate === true, status: String(data.status), reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : null, entry: plainObject(data.entry) ? data.entry : null };
}
