const ALLOWED_STATUSES = new Set(['Sourced', 'Screening', 'Interview', 'Offered', 'Placed', 'Rejected']);
const ALLOWED_CONSENT = new Set(['Not captured', 'Captured', 'Withdrawn']);
const ALLOWED_PROFILE_FIELDS = new Set([
  'recordCode', 'name', 'role', 'email', 'phone', 'location', 'experience', 'skills',
  'status', 'source', 'recruiterId', 'recruiter', 'vendorId', 'vendorName',
  'workHistory', 'education', 'consentStatus', 'consentDate', 'retentionUntil',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE_KEYS = new Set([
  'id', 'recordCode', 'role', 'experience', 'status', 'source', 'recruiterId', 'vendorId',
  'skills', 'consentStatus', 'consentDate', 'needsReview', 'history', 'createdAt', 'updatedAt',
]);
const PII_KEYS = new Set([
  'name', 'email', 'phone', 'location', 'workHistory', 'education', 'consentWithdrawnAt', 'retentionUntil',
]);
function text(value, maximum, nullable = false, requireTrim = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || value.length > maximum || (requireTrim && value !== value.trim())) throw new Error('RecruitOS candidate detail contains invalid text.');
  return value;
}
function nullableId(value) {
  if (value == null) return null;
  return text(value, 128, false, true) || null;
}
function timestamp(value, nullable = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || !value || !Number.isFinite(Date.parse(value))) throw new Error('RecruitOS candidate detail contains an invalid timestamp.');
  return value;
}
function calendarDate(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('RecruitOS candidate detail contains an invalid date.');
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new Error('RecruitOS candidate detail contains an invalid date.');
  return value;
}
function stringArray(value, label, maximumItems, maximumLength) {
  if (!Array.isArray(value) || value.length > maximumItems || !value.every((item) => typeof item === 'string' && item.length > 0 && item.length <= maximumLength && item === item.trim())) {
    throw new Error('RecruitOS candidate detail contains an invalid ' + label + '.');
  }
  return value.slice();
}
function normalizeHistory(value) {
  if (!Array.isArray(value) || value.length > 50) throw new Error('RecruitOS candidate detail history is invalid.');
  return value.map((event) => {
    if (!event || typeof event !== 'object' || Array.isArray(event)
      || Object.keys(event).some((key) => !['eventId', 'action', 'changedFields', 'occurredAt'].includes(key))
      || typeof event.eventId !== 'string' || !UUID.test(event.eventId)
      || !['created', 'updated'].includes(event.action)
      || !Array.isArray(event.changedFields) || event.changedFields.length > 80
      || !event.changedFields.every((field) => typeof field === 'string' && field.length > 0 && field.length <= 64 && ALLOWED_PROFILE_FIELDS.has(field))) {
      throw new Error('RecruitOS candidate detail history contains an invalid event.');
    }
    return { eventId: event.eventId.toLowerCase(), action: event.action, changedFields: [...new Set(event.changedFields)], occurredAt: timestamp(event.occurredAt) };
  });
}
/** Validates the service-role detail RPC envelope; SQL returns candidate PII only for an authorized scope. */
export function normalizeCandidateRegistryRecord(data, { includePii = false } = {}) {
  if (typeof includePii !== 'boolean' || !data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean') throw new Error('RecruitOS candidate detail registry returned an invalid response.');
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS candidate detail registry returned an inconsistent compatibility marker.');
    return { projectionReady: false, record: null };
  }
  if (data.total === 0 && data.rows.length === 0) return { projectionReady: true, record: null };
  if (data.total !== 1 || data.rows.length !== 1) throw new Error('RecruitOS candidate detail registry returned an invalid record count.');
  const row = data.rows[0];
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('RecruitOS candidate detail registry returned an invalid record.');
  const allowedKeys = new Set([...BASE_KEYS, ...(includePii ? PII_KEYS : [])]);
  if (Object.keys(row).some((key) => !allowedKeys.has(key))
    || [...BASE_KEYS].some((key) => !Object.prototype.hasOwnProperty.call(row, key))
    || (includePii && [...PII_KEYS].some((key) => !Object.prototype.hasOwnProperty.call(row, key)))
    || (!includePii && [...PII_KEYS].some((key) => Object.prototype.hasOwnProperty.call(row, key)))) {
    throw new Error('RecruitOS candidate detail registry returned fields outside the authorized projection.');
  }
  const id = text(row.id, 128, false, true);
  const recordCode = text(row.recordCode, 64);
  const role = text(row.role, 160);
  const experience = text(row.experience, 80);
  const source = text(row.source, 80);
  if (!id || !ALLOWED_STATUSES.has(row.status) || !ALLOWED_CONSENT.has(row.consentStatus) || typeof row.needsReview !== 'boolean') {
    throw new Error('RecruitOS candidate detail registry returned invalid identity or lifecycle fields.');
  }
  const record = {
    id, recordCode, role, experience, status: row.status, source,
    recruiterId: nullableId(row.recruiterId), vendorId: nullableId(row.vendorId),
    skills: stringArray(row.skills, 'skills', 50, 80),
    consentStatus: row.consentStatus, consentDate: calendarDate(row.consentDate),
    needsReview: row.needsReview, history: normalizeHistory(row.history),
    createdAt: timestamp(row.createdAt, true), updatedAt: timestamp(row.updatedAt, true),
  };
  if (includePii) {
    record.name = text(row.name, 160);
    record.email = text(row.email, 254);
    record.phone = text(row.phone, 80);
    record.location = text(row.location, 160);
    record.workHistory = stringArray(row.workHistory, 'work history', 50, 2000);
    record.education = stringArray(row.education, 'education history', 50, 2000);
    record.consentWithdrawnAt = timestamp(row.consentWithdrawnAt, true);
    record.retentionUntil = calendarDate(row.retentionUntil);
  }
  return { projectionReady: true, record };
}
