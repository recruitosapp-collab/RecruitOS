const ALLOWED_STATUSES = new Set(['Scheduled', 'Awaiting Feedback', 'Completed', 'Cancelled']);
const ALLOWED_OUTCOMES = new Set(['', 'Positive', 'Hold', 'Negative', 'Reschedule']);
const ALLOWED_TYPES = new Set(['Video', 'Phone', 'In-person']);
const ALLOWED_ACTIONS = new Set(['scheduled', 'rescheduled', 'feedback_recorded', 'status_changed', 'feedback_updated', 'updated', 'cancelled_consent']);
const TRACKED_FIELDS = new Set([
  'candidateId', 'requirementId', 'clientId', 'candidate', 'role', 'client',
  'round', 'date', 'time', 'timeZone', 'durationMinutes', 'type', 'interviewer', 'meetingLink',
  'status', 'outcome', 'feedback', 'followUpDate', 'cancelReason',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE_KEYS = new Set([
  'id', 'recordCode', 'candidateId', 'candidateCode', 'requirementId', 'clientId', 'client',
  'role', 'round', 'date', 'time', 'timeZone', 'durationMinutes', 'startAtUtc', 'endAtUtc',
  'type', 'interviewer', 'meetingLink', 'status', 'outcome', 'feedback', 'followUpDate',
  'cancelReason', 'history', 'createdAt', 'updatedAt',
]);
const PII_KEYS = new Set(['candidate']);

function text(value, maximum, nullable = false, requireTrim = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || value.length > maximum || (requireTrim && value !== value.trim())) {
    throw new Error('RecruitOS interview detail contains invalid text.');
  }
  return value;
}

function nullableId(value) {
  if (value == null || value === '') return null;
  return text(value, 128, false, true);
}

function timestamp(value, nullable = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || !value.trim() || !Number.isFinite(Date.parse(value))) {
    throw new Error('RecruitOS interview detail contains an invalid timestamp.');
  }
  return value;
}

function calendarDate(value, nullable = false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('RecruitOS interview detail contains an invalid date.');
  }
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error('RecruitOS interview detail contains an invalid date.');
  }
  return value;
}

function normalizeHistory(value) {
  if (!Array.isArray(value) || value.length > 50) throw new Error('RecruitOS interview detail history is invalid.');
  const seen = new Set();
  return value.map((event) => {
    if (!event || typeof event !== 'object' || Array.isArray(event)
      || Object.keys(event).some((key) => !['eventId', 'action', 'changedFields', 'occurredAt'].includes(key))
      || typeof event.eventId !== 'string' || !UUID.test(event.eventId)
      || !ALLOWED_ACTIONS.has(event.action)
      || !Array.isArray(event.changedFields) || event.changedFields.length > TRACKED_FIELDS.size
      || !event.changedFields.every((field) => typeof field === 'string' && TRACKED_FIELDS.has(field))
      || seen.has(event.eventId.toLowerCase())) {
      throw new Error('RecruitOS interview detail history contains an invalid event.');
    }
    seen.add(event.eventId.toLowerCase());
    return {
      eventId: event.eventId.toLowerCase(),
      action: event.action,
      changedFields: [...new Set(event.changedFields)],
      occurredAt: timestamp(event.occurredAt),
    };
  });
}

/** Validates the service-role interview detail RPC envelope and its scope-dependent candidate-name projection. */
export function normalizeInterviewRegistryRecord(data, { includeCandidatePii = false } = {}) {
  if (typeof includeCandidatePii !== 'boolean' || !data || typeof data !== 'object' || Array.isArray(data)
    || Object.keys(data).some((key) => !['rows', 'total', 'projection_ready'].includes(key))
    || !Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS interview detail registry returned an invalid response.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) {
      throw new Error('RecruitOS interview detail registry returned an inconsistent compatibility marker.');
    }
    return { projectionReady: false, record: null };
  }
  if (data.total === 0 && data.rows.length === 0) return { projectionReady: true, record: null };
  if (data.total !== 1 || data.rows.length !== 1) {
    throw new Error('RecruitOS interview detail registry returned an invalid record count.');
  }
  const row = data.rows[0];
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error('RecruitOS interview detail registry returned an invalid record.');
  }
  const allowedKeys = new Set([...BASE_KEYS, ...(includeCandidatePii ? PII_KEYS : [])]);
  if (Object.keys(row).some((key) => !allowedKeys.has(key))
    || [...BASE_KEYS].some((key) => !Object.prototype.hasOwnProperty.call(row, key))
    || (includeCandidatePii && !Object.prototype.hasOwnProperty.call(row, 'candidate'))
    || (!includeCandidatePii && Object.prototype.hasOwnProperty.call(row, 'candidate'))) {
    throw new Error('RecruitOS interview detail registry returned fields outside the authorized projection.');
  }

  const id = text(row.id, 100, false, true);
  const recordCode = text(row.recordCode, 40, false, true);
  const candidateId = text(row.candidateId, 128, false, true);
  const candidateCode = text(row.candidateCode, 40);
  const role = text(row.role, 200, false, true);
  const round = text(row.round, 80, false, true);
  const date = calendarDate(row.date);
  const time = text(row.time, 5, false, true);
  const timeZone = text(row.timeZone, 80, false, true);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('RecruitOS interview detail contains an invalid local time.');
  if (!ALLOWED_STATUSES.has(row.status) || !ALLOWED_TYPES.has(row.type) || !ALLOWED_OUTCOMES.has(row.outcome)) {
    throw new Error('RecruitOS interview detail contains an invalid lifecycle state.');
  }
  if (!Number.isInteger(row.durationMinutes) || row.durationMinutes < 15 || row.durationMinutes > 480 || row.durationMinutes % 5 !== 0) {
    throw new Error('RecruitOS interview detail contains an invalid duration.');
  }
  const startAtUtc = timestamp(row.startAtUtc, true);
  const endAtUtc = timestamp(row.endAtUtc, true);
  if ((startAtUtc && !endAtUtc) || (!startAtUtc && endAtUtc)
    || (row.status === 'Scheduled' && (!startAtUtc || !endAtUtc))
    || (startAtUtc && endAtUtc && Date.parse(endAtUtc) - Date.parse(startAtUtc) !== row.durationMinutes * 60000)) {
    throw new Error('RecruitOS interview detail contains an invalid UTC interval.');
  }
  if ((row.status === 'Awaiting Feedback' && !row.followUpDate)
    || (row.status === 'Completed' && !['Positive', 'Hold', 'Negative'].includes(row.outcome))
    || (['Cancelled', 'Awaiting Feedback'].includes(row.status) && row.outcome !== '')
    || (row.status === 'Scheduled' && !['', 'Reschedule'].includes(row.outcome))) {
    throw new Error('RecruitOS interview detail contains an inconsistent status and outcome.');
  }
  const meetingLink = text(row.meetingLink, 2048);
  if (meetingLink && !/^https?:\/\/[^\s]+$/i.test(meetingLink)) {
    throw new Error('RecruitOS interview detail contains an invalid meeting link.');
  }
  const record = {
    id,
    recordCode,
    candidateId,
    candidateCode,
    requirementId: nullableId(row.requirementId),
    clientId: nullableId(row.clientId),
    client: text(row.client, 200),
    role,
    round,
    date,
    time,
    timeZone,
    durationMinutes: row.durationMinutes,
    startAtUtc,
    endAtUtc,
    type: row.type,
    interviewer: text(row.interviewer, 200),
    meetingLink,
    status: row.status,
    outcome: row.outcome,
    feedback: text(row.feedback, 5000),
    followUpDate: calendarDate(row.followUpDate, true),
    cancelReason: text(row.cancelReason, 500),
    history: normalizeHistory(row.history),
    createdAt: timestamp(row.createdAt),
    updatedAt: timestamp(row.updatedAt),
  };
  if (includeCandidatePii) record.candidate = text(row.candidate, 200, false, true);
  return { projectionReady: true, record };
}
