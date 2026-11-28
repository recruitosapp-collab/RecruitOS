const PLACEMENT_STATUSES = new Set(['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled']);
const CASE_STATUSES = new Set(['Not applicable', 'Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined']);
const REPLACEMENT_ACTIONS = new Set(['reported', 'status_changed', 'note_added']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(label) {
  throw new Error('RecruitOS placement detail ' + label + ' is invalid.');
}

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label);
  return value;
}

function onlyKeys(value, allowed, label) {
  for (const key of Object.keys(value)) if (!allowed.has(key)) fail(label);
}

function text(value, max, label, optional = false) {
  if (optional && (value === null || value === undefined || value === '')) return null;
  if (typeof value !== 'string' || value.length > max || value !== value.trim() || !value) fail(label);
  return value;
}

function dateOnly(value, label) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(label);
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail(label);
  return value;
}

function timestamp(value, label, optional = true) {
  if (value === null || value === undefined || value === '') {
    if (optional) return null;
    fail(label);
  }
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) fail(label);
  return value;
}

function amount(value, label) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0
    || !Number.isSafeInteger(Math.round(value * 100))
    || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) fail(label);
  return value;
}

function checklist(value) {
  if (!Array.isArray(value) || value.length > 100) fail('offer checklist');
  const ids = new Set();
  const labels = new Set();
  return value.map((source) => {
    const row = object(source, 'offer checklist row');
    onlyKeys(row, new Set(['id', 'label', 'required', 'done', 'completed_at']), 'offer checklist row');
    const id = text(row.id, 100, 'offer document id');
    const label = text(row.label, 120, 'offer document label');
    const normalizedLabel = label.toLocaleLowerCase();
    if (ids.has(id) || labels.has(normalizedLabel)) fail('duplicate offer checklist item');
    ids.add(id);
    labels.add(normalizedLabel);
    if (typeof row.required !== 'boolean' || typeof row.done !== 'boolean') fail('offer checklist flags');
    const completedAt = timestamp(row.completed_at, 'offer checklist completion');
    if ((row.done && !completedAt) || (!row.done && completedAt)) fail('offer checklist completion state');
    return { id, label, required: row.required, done: row.done, completedAt };
  });
}

function offerHistory(value) {
  if (!Array.isArray(value) || value.length > 20) fail('offer checklist history');
  const seen = new Set();
  return value.map((source) => {
    const row = object(source, 'offer checklist history row');
    onlyKeys(row, new Set(['event_id', 'document_id', 'action', 'label', 'occurred_at']), 'offer checklist history row');
    const eventId = text(row.event_id, 36, 'offer checklist event id');
    if (!UUID.test(eventId) || seen.has(eventId)) fail('offer checklist event id');
    seen.add(eventId);
    if (row.action !== 'document_completed') fail('offer checklist event action');
    return {
      eventId,
      documentId: text(row.document_id, 100, 'offer document id'),
      action: row.action,
      label: text(row.label, 120, 'offer document label'),
      occurredAt: timestamp(row.occurred_at, 'offer checklist event time', false),
    };
  });
}

function replacementHistory(value) {
  if (!Array.isArray(value) || value.length > 20) fail('replacement history');
  const seen = new Set();
  return value.map((source) => {
    const row = object(source, 'replacement history row');
    onlyKeys(row, new Set(['event_id', 'action', 'from_status', 'to_status', 'occurred_at']), 'replacement history row');
    const eventId = text(row.event_id, 36, 'replacement event id');
    if (!UUID.test(eventId) || seen.has(eventId)) fail('replacement event id');
    seen.add(eventId);
    if (!REPLACEMENT_ACTIONS.has(row.action)
      || !CASE_STATUSES.has(row.from_status) || !CASE_STATUSES.has(row.to_status)) fail('replacement event transition');
    return {
      eventId,
      action: row.action,
      fromStatus: row.from_status,
      toStatus: row.to_status,
      occurredAt: timestamp(row.occurred_at, 'replacement event time', false),
    };
  });
}

/**
 * Validate the bounded tenant RPC envelope and construct a strict public detail
 * projection. The database omits candidate_name unless the caller has both
 * candidate read and PII scopes plus the Candidates role/plan entitlement.
 */
export function normalizePlacementRegistryRecord(data, { includeCandidatePii = false } = {}) {
  if (typeof includeCandidatePii !== 'boolean') fail('PII option');
  const envelope = object(data, 'RPC envelope');
  onlyKeys(envelope, new Set(['projection_ready', 'record']), 'RPC envelope');
  if (typeof envelope.projection_ready !== 'boolean') fail('projection marker');
  if (!envelope.projection_ready) {
    if (envelope.record !== null) fail('incomplete projection marker');
    return { projectionReady: false, record: null };
  }
  if (envelope.record === null) return { projectionReady: true, record: null };

  const row = object(envelope.record, 'record');
  const allowed = new Set([
    'id', 'record_code', 'candidate_id', 'candidate_code', 'candidate_name',
    'client_id', 'client_name', 'requirement_id', 'role', 'recruiter_id', 'vendor_id',
    'status', 'offered_ctc', 'placement_fee', 'currency', 'offer_date', 'joining_date',
    'guarantee_days', 'guarantee_until', 'offer_checklist', 'offer_checklist_history',
    'replacement_case_status', 'replacement_case_id', 'replacement_reported_at',
    'replacement_opened_at', 'replacement_closed_at', 'replacement_case_history',
    'created_at', 'updated_at',
  ]);
  onlyKeys(row, allowed, 'record fields');
  if (!includeCandidatePii && Object.prototype.hasOwnProperty.call(row, 'candidate_name')) fail('unauthorized candidate PII');
  if (includeCandidatePii && !Object.prototype.hasOwnProperty.call(row, 'candidate_name')) fail('missing authorized candidate PII');

  if (!PLACEMENT_STATUSES.has(row.status)) fail('status');
  if (!CASE_STATUSES.has(row.replacement_case_status)) fail('replacement case status');
  if (typeof row.currency !== 'string' || !/^[A-Z]{3}$/.test(row.currency)) fail('currency');
  if (!Number.isInteger(row.guarantee_days) || row.guarantee_days < 0 || row.guarantee_days > 3650) fail('guarantee days');

  const recordCode = text(row.record_code, 40, 'record code');
  const id = text(row.id, 100, 'placement id');
  const record = {
    id,
    recordCode,
    placementCode: recordCode,
    candidateId: text(row.candidate_id, 128, 'candidate id'),
    candidateCode: text(row.candidate_code, 40, 'candidate code', true),
    clientId: text(row.client_id, 128, 'client id'),
    clientName: text(row.client_name, 200, 'client name'),
    requirementId: text(row.requirement_id, 128, 'requirement id', true),
    role: typeof row.role === 'string' && row.role.length <= 200 ? row.role : fail('role'),
    recruiterId: text(row.recruiter_id, 128, 'recruiter id', true),
    vendorId: text(row.vendor_id, 128, 'vendor id', true),
    status: row.status,
    offeredCtc: amount(row.offered_ctc, 'offered CTC'),
    placementFee: amount(row.placement_fee, 'placement fee'),
    currency: row.currency,
    offerDate: dateOnly(row.offer_date, 'offer date'),
    joiningDate: dateOnly(row.joining_date, 'joining date'),
    guaranteeDays: row.guarantee_days,
    guaranteeEndDate: dateOnly(row.guarantee_until, 'guarantee end date'),
    offerChecklist: checklist(row.offer_checklist),
    offerChecklistHistory: offerHistory(row.offer_checklist_history),
    replacementCaseStatus: row.replacement_case_status,
    replacementCaseId: text(row.replacement_case_id, 100, 'replacement case id', true),
    replacementReportedAt: dateOnly(row.replacement_reported_at, 'replacement reported date'),
    replacementOpenedAt: timestamp(row.replacement_opened_at, 'replacement opened time'),
    replacementClosedAt: dateOnly(row.replacement_closed_at, 'replacement closed date'),
    replacementCaseHistory: replacementHistory(row.replacement_case_history),
    createdAt: timestamp(row.created_at, 'created time', false),
    updatedAt: timestamp(row.updated_at, 'updated time', false),
  };
  if (includeCandidatePii) record.candidateName = text(row.candidate_name, 200, 'candidate name');
  return { projectionReady: true, record };
}
