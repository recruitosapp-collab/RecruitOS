const ALLOWED_STAGES = new Set([
  'Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer', 'Offered',
  'Placed', 'Rejected', 'Withdrawn', 'Selected', 'Joined',
]);
const MAX_ID_LENGTH = 128;
const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 500_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const text = (value) => String(value ?? '').trim();
const normalized = (value) => text(value).toLowerCase();
const idOf = (row) => text(row?.id ?? row?.submissionId ?? row?.submission_id);

function pipelineHistoryRows(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-20).map((event) => ({
    eventId: text(event?.eventId ?? event?.id ?? event?.event_id),
    fromStage: text(event?.fromStage ?? event?.from_stage) || null,
    toStage: text(event?.toStage ?? event?.stage ?? event?.to_stage),
    action: text(event?.action),
    occurredAt: event?.occurredAt ?? event?.at ?? event?.occurred_at ?? null,
  })).filter((event) => UUID_PATTERN.test(event.eventId)
    && event.toStage && ALLOWED_STAGES.has(event.toStage)
    && (!event.fromStage || ALLOWED_STAGES.has(event.fromStage))
    && ['submitted', 'stage_changed', 'notes_updated', 'consent_withdrawn'].includes(event.action)
    && event.occurredAt && Number.isFinite(Date.parse(event.occurredAt)));
}

function integerParam(value, fallback, minimum, maximum, label) {
  if (value == null || value === '') return { value: fallback };
  if (!/^[0-9]+$/.test(String(value))) return { error: label + ' must be a whole number.' };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    return { error: label + ' is outside the allowed range.' };
  }
  return { value: parsed };
}

function enumParam(value, allowed, label) {
  const raw = text(value);
  if (!raw || raw.toLowerCase() === 'all') return { value: null };
  const match = [...allowed].find((item) => item.toLowerCase() === raw.toLowerCase());
  return match ? { value: match } : { error: label + ' filter is invalid.' };
}

/** Parses the bounded, ID-filtered submission list contract. Free-text search is intentionally absent. */
export function parseSubmissionListQuery(searchParams) {
  const status = enumParam(searchParams?.get?.('status'), ALLOWED_STAGES, 'Submission stage');
  if (status.error) return { ok: false, error: status.error };

  const ids = {
    clientId: text(searchParams?.get?.('clientId')),
    requirementId: text(searchParams?.get?.('requirementId')),
    candidateId: text(searchParams?.get?.('candidateId')),
    recruiterId: text(searchParams?.get?.('recruiterId')),
    vendorId: text(searchParams?.get?.('vendorId')),
  };
  if (Object.values(ids).some((value) => value.length > MAX_ID_LENGTH)) {
    return { ok: false, error: 'Submission relationship filter is invalid.' };
  }

  const page = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (page.error) return { ok: false, error: page.error };
  const pageSize = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSize.error) return { ok: false, error: pageSize.error };
  const offset = (page.value - 1) * pageSize.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) {
    return { ok: false, error: 'Submission page is outside the allowed range.' };
  }

  return { ok: true, value: {
    ...ids,
    status: status.value,
    page: page.value,
    pageSize: pageSize.value,
    offset,
  } };
}

function submissionListRow(source) {
  const row = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  const stage = text(row.stage ?? row.status);
  const result = {
    id: idOf(row),
    submissionId: idOf(row),
    candidateId: text(row.candidateId ?? row.candidateRecordId ?? row.candidate_record_id),
    requirementId: text(row.requirementId ?? row.requirementRecordId ?? row.requirement_record_id),
    requirementCode: text(row.requirementCode ?? row.requirement_code),
    clientId: text(row.clientId ?? row.clientRecordId ?? row.client_record_id) || null,
    recruiterId: text(row.recruiterId ?? row.recruiter_id) || null,
    vendorId: text(row.vendorId ?? row.vendor_id) || null,
    source: text(row.source) || 'Direct',
    stage,
    status: stage,
    submittedAt: row.submittedAt ?? row.submitted_at ?? null,
    updatedAt: row.updatedAt ?? row.updated_at ?? null,
    pipelineHistory: pipelineHistoryRows(row.pipelineHistory ?? row.stageHistory),
  };
  if (typeof row.candidateName === 'string' && row.candidateName.trim()) {
    result.candidateName = row.candidateName.trim();
  }
  return result;
}

function workspaceSubmissionRows(workspace) {
  if (workspace?.submissions != null) {
    if (!Array.isArray(workspace.submissions)) throw new Error('Submission compatibility register is invalid.');
    return workspace.submissions;
  }
  if (!Array.isArray(workspace?.candidates)) {
    throw new Error('Submission compatibility register is unavailable.');
  }
  return workspace.candidates.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error('Submission compatibility register contains an invalid candidate.');
    }
    if (candidate.submissions == null) return [];
    if (!Array.isArray(candidate.submissions)) throw new Error('Candidate submission compatibility register is invalid.');
    return candidate.submissions.map((submission) => ({
      ...submission,
      candidateId: submission?.candidateId || candidate.id,
      candidateName: submission?.candidateName || candidate.name,
    }));
  });
}

/** Complete-register compatibility reader; candidate names remain subject to the separate PII response scope. */
export function listSubmissionsFromWorkspace(workspace, query) {
  const source = workspaceSubmissionRows(workspace);
  const ids = new Set();
  for (const item of source) {
    const row = submissionListRow(item);
    if (!row.id || !row.candidateId || !row.requirementId || !ALLOWED_STAGES.has(row.stage) || ids.has(row.id)) {
      throw new Error('Submission compatibility register contains an invalid or duplicate record; reconcile it before paging.');
    }
    ids.add(row.id);
  }

  const filtered = source.filter((item) => {
    const row = submissionListRow(item);
    if (query?.status && row.stage !== query.status) return false;
    if (query?.clientId && row.clientId !== query.clientId) return false;
    if (query?.requirementId && row.requirementId !== query.requirementId) return false;
    if (query?.candidateId && row.candidateId !== query.candidateId) return false;
    if (query?.recruiterId && row.recruiterId !== query.recruiterId) return false;
    if (query?.vendorId && row.vendorId !== query.vendorId) return false;
    return true;
  }).sort((left, right) => {
    const leftTime = Date.parse(left?.updatedAt ?? left?.updated_at ?? '');
    const rightTime = Date.parse(right?.updatedAt ?? right?.updated_at ?? '');
    const a = Number.isFinite(leftTime) ? leftTime : null;
    const b = Number.isFinite(rightTime) ? rightTime : null;
    if (a !== b) {
      if (a == null) return 1;
      if (b == null) return -1;
      return b - a;
    }
    return idOf(left).localeCompare(idOf(right));
  });

  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize).map(submissionListRow),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the service-role RPC page before any row reaches the public API projection. */
export function normalizeSubmissionRegistryPage(result, query) {
  const rows = result?.rows;
  const total = Number(result?.total);
  const projectionReady = result?.projection_ready ?? result?.projectionReady;
  if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < 0
    || typeof projectionReady !== 'boolean' || rows.length > query.pageSize
    || (rows.length > 0 && total < query.offset + rows.length)) {
    throw new Error('RecruitOS submission registry returned an invalid page.');
  }
  if (!projectionReady) {
    if (rows.length !== 0 || total !== 0) {
      throw new Error('RecruitOS submission registry returned an inconsistent compatibility marker.');
    }
    return {
      rows: [], total: 0, page: query.page, pageSize: query.pageSize,
      projectionReady: false, source: 'workspace_compatibility',
    };
  }

  const normalizedRows = rows.map((row) => {
    const value = submissionListRow(row);
    if (!value.id || !value.candidateId || !value.requirementId || !ALLOWED_STAGES.has(value.stage)) {
      throw new Error('RecruitOS submission registry returned an invalid submission row.');
    }
    return value;
  });
  if (new Set(normalizedRows.map((row) => row.id)).size !== normalizedRows.length) {
    throw new Error('RecruitOS submission registry returned duplicate submission IDs.');
  }
  return {
    rows: normalizedRows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: true,
    source: 'relational',
  };
}
