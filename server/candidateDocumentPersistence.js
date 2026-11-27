import { applyCandidateRegistryLifecycle } from './candidateRegistryValidation.js';
import { buildCandidateWorkflowPayload } from './candidateRegistryPersistence.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const RETENTION_STATUSES = new Set(['Reviewed', 'Review Required']);
const AUDIT_FIELDS = [
  'title', 'fileName', 'mimeType', 'fileSize', 'contentSha256',
  'retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason',
  'relatedRecordType', 'relatedRecordId', 'candidateId', 'candidateIds',
];

function idOf(value) { return String(value ?? '').trim(); }
function text(value, max = 500) { return String(value ?? '').trim().slice(0, max); }
function fail(message, status = 409) { throw Object.assign(new Error(message), { status }); }
function validDateOnly(value) {
  const date = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
function validTimestamp(value) {
  if (!value) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function candidateIds(document) {
  return [
    document?.relatedRecordId,
    document?.candidateId,
    ...(Array.isArray(document?.candidateIds) ? document.candidateIds : []),
  ].filter((value) => value != null).map(idOf).filter(Boolean);
}

function resolveCandidate(document, candidates) {
  if (document?.relatedRecordType != null && document.relatedRecordType !== 'Candidates') {
    fail('Candidate CVs must link to a candidate record, not another record type.');
  }
  const ids = [...new Set(candidateIds(document))];
  if (ids.length > 1) fail('All candidate CV link fields must reference the same candidate.');
  if (ids.length === 1) {
    const matches = candidates.filter((candidate) => idOf(candidate?.id) === ids[0]);
    if (matches.length !== 1) fail('The linked candidate must exist exactly once in this tenant.');
    return matches[0];
  }
  const names = new Set([document?.candidate, document?.relatedTo].filter(Boolean).map((value) => text(value, 160).toLowerCase()));
  const matches = candidates.filter((candidate) => names.has(text(candidate?.name, 160).toLowerCase()));
  if (matches.length !== 1) fail('A legacy candidate CV must resolve to exactly one candidate before relational registration.');
  return matches[0];
}

export function normalizeCandidateDocumentLinks(documents, candidates) {
  if (!Array.isArray(documents) || !Array.isArray(candidates)) fail('Candidate document and candidate collections must be arrays.', 400);
  return documents.map((document) => {
    if (document?.type !== 'Candidate CV') return document;
    const documentId = idOf(document.id);
    const title = String(document.title ?? '').trim();
    if (!documentId || documentId.length > 128 || !title || title.length > 200) fail('Candidate CV ID and title are required and must be within their length limits.', 400);
    const candidate = resolveCandidate(document, candidates);
    const candidateId = idOf(candidate.id);
    return {
      ...document,
      relatedRecordType: 'Candidates',
      relatedRecordId: candidateId,
      candidateId,
      candidateIds: [candidateId],
      candidate: text(candidate.name, 160),
      relatedTo: text(document.relatedTo || candidate.name, 160),
    };
  });
}

function candidateCvRows(documents) {
  return (Array.isArray(documents) ? documents : [])
    .filter((document) => document?.type === 'Candidate CV')
    .sort((a, b) => idOf(a.id).localeCompare(idOf(b.id)));
}

function comparableDocument(document) {
  return {
    id: idOf(document?.id),
    relatedRecordType: document?.relatedRecordType || null,
    relatedRecordId: idOf(document?.relatedRecordId),
    privateFile: document?.privateFile === true,
    privateFileKey: idOf(document?.privateFileKey),
    contentSha256: idOf(document?.contentSha256).toLowerCase(),
    fileData: typeof document?.fileData === 'string' ? true : false,
    ...Object.fromEntries(AUDIT_FIELDS.map((field) => [field, document?.[field] ?? null])),
  };
}

export function hasCandidateDocumentChanges(before, after) {
  return JSON.stringify(candidateCvRows(before).map(comparableDocument))
    !== JSON.stringify(candidateCvRows(after).map(comparableDocument));
}

function projection(document, candidate, actorId, at, deleted = false, legacy = false) {
  const fileKey = idOf(document.privateFileKey);
  if (fileKey && !UUID_PATTERN.test(fileKey)) fail('Candidate CV private storage reference is invalid.', 400);
  if (document.privateFile === true && !fileKey) fail('Private candidate CV metadata must include its storage reference.', 400);
  if (document.privateFile !== true && fileKey) fail('Candidate CV storage metadata is inconsistent.', 400);

  const fileSize = document.fileSize == null || document.fileSize === ''
    ? null : Number(document.fileSize);
  if (fileSize !== null && (!Number.isSafeInteger(fileSize) || fileSize < 0 || fileSize > MAX_FILE_BYTES)) {
    fail('Candidate CV file size is invalid.', 400);
  }
  const rawMimeType = String(document.mimeType ?? '').trim();
  if (rawMimeType.length > 120) fail('Candidate CV MIME type is invalid.', 400);
  const mimeType = rawMimeType || null;
  if (mimeType && !/^[\w.+-]+\/[\w.+-]+$/.test(mimeType)) fail('Candidate CV MIME type is invalid.', 400);

  const rawHash = String(document.contentSha256 ?? '').trim().toLowerCase();
  if (rawHash && (rawHash.length !== 64 || !SHA256_PATTERN.test(rawHash))) fail('Candidate CV checksum is invalid.', 400);

  const retentionUntil = validDateOnly(candidate.retentionUntil) ? candidate.retentionUntil : null;
  const rawRetentionStatus = text(document.retentionStatus, 32);
  let retentionStatus = RETENTION_STATUSES.has(rawRetentionStatus) ? rawRetentionStatus : null;
  const retentionReviewAt = validTimestamp(document.retentionReviewAt) ? document.retentionReviewAt : null;
  const retentionReviewBy = idOf(document.retentionReviewBy) || null;
  const retentionReason = text(document.retentionReason, 500) || null;
  const invalidReviewedSnapshot = retentionStatus === 'Reviewed' && (!retentionReviewAt || !retentionReviewBy);
  const invalidRetentionSnapshot = Boolean(candidate.retentionUntil && !retentionUntil)
    || Boolean(rawRetentionStatus && !retentionStatus)
    || Boolean(document.retentionReviewAt && !retentionReviewAt)
    || invalidReviewedSnapshot;
  if (invalidReviewedSnapshot) retentionStatus = null;

  return {
    document_id: idOf(document.id),
    candidate_record_id: idOf(candidate.id),
    title: text(document.title, 200),
    file_name: text(document.fileName || document.name, 255) || null,
    private_file_key: fileKey || null,
    content_sha256: rawHash || null,
    mime_type: mimeType,
    file_size: fileSize,
    retention_until: retentionUntil,
    retention_status: retentionStatus,
    retention_review_at: retentionReviewAt,
    retention_review_by: retentionReviewBy,
    retention_reason: retentionReason,
    needs_review: !fileKey || !rawHash || !retentionUntil || (Boolean(fileKey) && (!mimeType || fileSize === null)) || invalidRetentionSnapshot,
    upload_attribution_verified: !legacy,
    uploaded_by: legacy ? 'legacy-import' : actorId,
    uploaded_at: at,
    updated_at: at,
    deleted_at: deleted ? at : null,
    deleted_by: deleted ? actorId : null,
  };
}

function makeEvent(document, candidate, action, changedFields, actorId, actorName, at, idFactory, metadata = {}) {
  const eventId = idOf(idFactory());
  if (!UUID_PATTERN.test(eventId)) fail('Candidate document event ID generator returned an invalid UUID.', 500);
  return {
    event_id: eventId,
    document_id: idOf(document.id),
    candidate_record_id: idOf(candidate.id),
    action,
    changed_fields: [...new Set(changedFields)],
    actor_id: actorId,
    actor_name: actorName,
    occurred_at: at,
    metadata,
  };
}

function documentEventChanges(before, after, candidates, actorId, actorName, at, idFactory) {
  const oldRows = new Map(candidateCvRows(before).map((row) => [idOf(row.id), row]));
  const newRows = new Map(candidateCvRows(after).map((row) => [idOf(row.id), row]));
  const events = [];

  for (const [id, document] of newRows) {
    const previous = oldRows.get(id);
    const candidate = resolveCandidate(document, candidates);
    if (previous) {
      const previousCandidate = resolveCandidate(previous, candidates);
      if (idOf(previousCandidate.id) !== idOf(candidate.id)) fail('A candidate CV cannot be reassigned to another candidate.');
      if (typeof document.fileData === 'string') fail('Candidate CV file content is immutable; upload a new document ID for a replacement.');
      if (idOf(previous.privateFileKey) && idOf(previous.privateFileKey) !== idOf(document.privateFileKey)) {
        fail('Candidate CV private file identity is immutable; upload a new document ID for a replacement.');
      }
      if (idOf(previous.contentSha256) && idOf(previous.contentSha256) !== idOf(document.contentSha256)) {
        fail('Candidate CV checksum is immutable after registration.');
      }
      const changed = AUDIT_FIELDS.filter((field) => JSON.stringify(previous[field] ?? null) !== JSON.stringify(document[field] ?? null));
      if ((typeof previous.fileData === 'string') !== (typeof document.fileData === 'string')) changed.push('inline_file_data');
      if (!changed.length && idOf(previous.privateFileKey) === idOf(document.privateFileKey)) continue;
      const retentionChanged = changed.some((field) => field.startsWith('retention'));
      const action = retentionChanged
        ? (document.retentionStatus === 'Reviewed' ? 'retention_reviewed' : 'retention_reopened')
        : 'updated';
      events.push(makeEvent(document, candidate, action, changed.length ? changed : ['file_metadata'], actorId, actorName, at, idFactory, {
        fileSize: Number.isSafeInteger(Number(document.fileSize)) ? Number(document.fileSize) : null,
        mimeType: text(document.mimeType, 120) || null,
      }));
    } else {
      events.push(makeEvent(document, candidate, 'uploaded', ['candidate', 'file', 'type'], actorId, actorName, at, idFactory, {
        fileSize: Number.isSafeInteger(Number(document.fileSize)) ? Number(document.fileSize) : null,
        mimeType: text(document.mimeType, 120) || null,
      }));
    }
  }

  for (const [id, document] of oldRows) {
    if (newRows.has(id)) continue;
    const candidate = resolveCandidate(document, candidates);
    events.push(makeEvent(document, candidate, 'deleted', ['deleted_at', 'deleted_by'], actorId, actorName, at, idFactory, {
      storageCleanupRequired: Boolean(document.privateFile && document.privateFileKey),
    }));
  }
  return events;
}

export function buildCandidateDocumentWorkflowPayload({
  tenantId, expectedDocuments = null, documents, candidates, actor, at = new Date().toISOString(),
  expectedWorkspace, workspace, auditEvents = [], idFactory = () => globalThis.crypto.randomUUID(),
}) {
  if (!UUID_PATTERN.test(idOf(tenantId))) fail('Candidate document tenant ID must be a valid UUID.', 400);
  if (expectedDocuments !== null && !Array.isArray(expectedDocuments)) fail('Expected document snapshot must be an array or null.', 400);
  if (!Array.isArray(documents) || !Array.isArray(candidates) || !Array.isArray(auditEvents)) {
    fail('Candidate document workflow snapshots are invalid.', 400);
  }
  const actorId = idOf(actor?.id);
  const actorName = text(actor?.name || actor?.email || 'Workspace member', 120);
  if (!actorId || !actorName) fail('A signed-in actor is required for candidate document changes.', 403);
  if (!validTimestamp(at)) fail('Candidate document workflow timestamp is invalid.', 400);

  const normalizedDocuments = normalizeCandidateDocumentLinks(documents, candidates);
  const events = documentEventChanges(expectedDocuments || [], normalizedDocuments, candidates, actorId, actorName, at, idFactory);
  if (!events.length) fail('Candidate document workflow requires at least one candidate document event.', 400);

  const oldRows = new Map(candidateCvRows(expectedDocuments || []).map((row) => [idOf(row.id), row]));
  const newRows = new Map(candidateCvRows(normalizedDocuments).map((row) => [idOf(row.id), row]));
  const candidateDocuments = [];

  for (const document of newRows.values()) {
    const candidate = resolveCandidate(document, candidates);
    const previous = oldRows.get(idOf(document.id));
    const row = projection(document, candidate, actorId, at, false, Boolean(previous));
    if (previous?.contentSha256 && !document.contentSha256) row.content_sha256 = null;
    candidateDocuments.push(row);
  }
  for (const [id, document] of oldRows) {
    if (newRows.has(id)) continue;
    const candidate = resolveCandidate(document, candidates);
    candidateDocuments.push(projection(document, candidate, actorId, at, true, true));
  }

  if (!expectedWorkspace || typeof expectedWorkspace !== 'object' || Array.isArray(expectedWorkspace)
    || !workspace || typeof workspace !== 'object' || Array.isArray(workspace)) {
    fail('Candidate document persistence requires the current tenant workspace snapshot.', 409);
  }
  const candidateResult = applyCandidateRegistryLifecycle(workspace, expectedWorkspace, actor, { at, idFactory });
  if (!candidateResult.ok) fail(candidateResult.error, candidateResult.status || 400);
  if (candidateResult.candidateEvents.length) fail('Candidate document writes cannot mutate candidate profiles; save profile changes first.', 409);
  const candidateWorkflow = buildCandidateWorkflowPayload({
    tenantId, expectedWorkspace, workspace, auditEvents: [],
    candidateRows: candidateResult.candidateRows,
    candidateSkills: candidateResult.candidateSkills,
    candidateEmployments: candidateResult.candidateEmployments,
    candidateEducation: candidateResult.candidateEducation,
    candidateEvents: [], submissions: [], pipelineEvents: [], projectionOnly: true,
  });

  return {
    p_tenant_id: tenantId,
    p_candidate_workflow: candidateWorkflow,
    p_expected_documents: expectedDocuments,
    p_documents: normalizedDocuments,
    p_candidate_documents: candidateDocuments,
    p_document_events: events,
    p_audit_events: auditEvents,
  };
}
