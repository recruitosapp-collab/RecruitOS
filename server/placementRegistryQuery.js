const ALLOWED_STATUSES = new Set(['Offer Draft', 'Offer Extended', 'Offer Accepted', 'Joined', 'Replacement', 'Cancelled']);
const ALLOWED_CASE_STATUSES = new Set(['Not applicable', 'Reported', 'Under review', 'Replacement in progress', 'Resolved', 'Declined']);
const MAX_QUERY_LENGTH = 120;
const MAX_ID_LENGTH = 128;
const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 500_000;
const idOf = (value) => String(value ?? '').trim();
const normalized = (value) => String(value ?? '').trim().toLowerCase();

function integerParam(value, fallback, minimum, maximum, label) {
  if (value == null || value === '') return { value: fallback };
  if (!/^[0-9]+$/.test(String(value))) return { error: label + ' must be a whole number.' };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return { error: label + ' is outside the allowed range.' };
  return { value: parsed };
}
function dateParam(value, label) {
  const text = String(value ?? '').trim();
  if (!text) return { value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { error: label + ' must use YYYY-MM-DD.' };
  const parsed = new Date(text + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) return { error: label + ' is not a valid calendar date.' };
  return { value: text };
}
function enumParam(value, allowed, label) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.toLowerCase() === 'all') return { value: null };
  const match = [...allowed].find((item) => item.toLowerCase() === raw.toLowerCase());
  return match ? { value: match } : { error: label + ' filter is invalid.' };
}

/** Parses bounded placement, offer and replacement-guarantee filters. */
export function parsePlacementListQuery(searchParams) {
  const query = String(searchParams?.get?.('q') ?? '').trim();
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Placement search text cannot exceed 120 characters.' };
  const status = enumParam(searchParams?.get?.('status'), ALLOWED_STATUSES, 'Placement status');
  if (status.error) return { ok: false, error: status.error };
  const caseStatus = enumParam(searchParams?.get?.('caseStatus'), ALLOWED_CASE_STATUSES, 'Replacement case status');
  if (caseStatus.error) return { ok: false, error: caseStatus.error };
  const ids = {};
  for (const [key, label] of [
    ['candidateId', 'Candidate'], ['clientId', 'Client'], ['requirementId', 'Requirement'],
    ['recruiterId', 'Recruiter'], ['vendorId', 'Vendor'],
  ]) {
    const value = idOf(searchParams?.get?.(key));
    if (value.length > MAX_ID_LENGTH) return { ok: false, error: label + ' filter is invalid.' };
    ids[key] = value || null;
  }
  const dateFrom = dateParam(searchParams?.get?.('dateFrom'), 'Placement date-from');
  if (dateFrom.error) return { ok: false, error: dateFrom.error };
  const dateTo = dateParam(searchParams?.get?.('dateTo'), 'Placement date-to');
  if (dateTo.error) return { ok: false, error: dateTo.error };
  if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) return { ok: false, error: 'Placement date-from cannot be later than date-to.' };
  const pageResult = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (pageResult.error) return { ok: false, error: pageResult.error };
  const pageSizeResult = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSizeResult.error) return { ok: false, error: pageSizeResult.error };
  const offset = (pageResult.value - 1) * pageSizeResult.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Placement page is outside the allowed range.' };
  return { ok: true, value: {
    query, status: status.value, caseStatus: caseStatus.value, ...ids,
    dateFrom: dateFrom.value, dateTo: dateTo.value,
    page: pageResult.value, pageSize: pageSizeResult.value, offset,
  } };
}

function placementSearchText(placement) {
  return [placement?.id, placement?.recordCode, placement?.candidate, placement?.candidateCode,
    placement?.client, placement?.role, placement?.recruiter, placement?.vendor].map(normalized).join('\n');
}
function eventRows(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-20).map((event) => ({
    id: idOf(event?.id ?? event?.event_id),
    placementId: idOf(event?.placementId ?? event?.placement_id),
    documentId: idOf(event?.documentId ?? event?.document_id) || undefined,
    action: String(event?.action || ''),
    fromStatus: String(event?.fromStatus ?? event?.from_status ?? ''),
    toStatus: String(event?.toStatus ?? event?.to_status ?? ''),
    reason: String(event?.reason || ''),
    requestedResolution: String(event?.requestedResolution ?? event?.requested_resolution ?? ''),
    note: String(event?.note || ''),
    resolutionNotes: String(event?.resolutionNotes ?? event?.resolution_notes ?? ''),
    label: String(event?.label || ''),
    actorId: idOf(event?.actorId ?? event?.actor_id),
    actorName: String(event?.actorName ?? event?.actor_name ?? ''),
    at: event?.at ?? event?.occurred_at ?? null,
  }));
}
function checklistRows(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => ({
    id: idOf(item?.id ?? item?.document_id), label: String(item?.label || ''),
    required: item?.required === true, done: item?.done === true || item?.is_completed === true,
    completedAt: item?.completedAt ?? item?.completed_at ?? null,
    completedBy: idOf(item?.completedBy ?? item?.completed_by) || null,
  }));
}
function placementListRow(source) {
  const row = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  return {
    ...row,
    id: idOf(row.id ?? row.placement_id),
    recordCode: String(row.recordCode ?? row.record_code ?? ''),
    candidateId: idOf(row.candidateId ?? row.candidate_record_id),
    candidate: String(row.candidate ?? row.candidate_name ?? ''),
    clientId: idOf(row.clientId ?? row.client_record_id),
    client: String(row.client ?? row.client_name ?? ''),
    requirementId: idOf(row.requirementId ?? row.requirement_record_id) || null,
    role: String(row.role ?? row.requirement_role ?? ''),
    recruiterId: idOf(row.recruiterId ?? row.recruiter_id) || null,
    recruiter: String(row.recruiter ?? row.recruiter_name ?? ''),
    vendorId: idOf(row.vendorId ?? row.vendor_id) || null,
    vendor: String(row.vendor ?? row.vendor_name ?? ''),
    status: String(row.status || ''),
    offerDate: row.offerDate ?? row.offer_date ?? null,
    joiningDate: row.joiningDate ?? row.joining_date ?? null,
    currency: String(row.currency || 'INR'),
    guaranteeDays: Number(row.guaranteeDays ?? row.guarantee_days ?? 0),
    guaranteeUntil: row.guaranteeUntil ?? row.guarantee_until ?? null,
    offerChecklist: checklistRows(row.offerChecklist ?? row.offer_checklist),
    offerChecklistHistory: eventRows(row.offerChecklistHistory ?? row.offer_checklist_history),
    replacementCaseStatus: String(row.replacementCaseStatus ?? row.case_status ?? 'Not applicable'),
    replacementCaseId: idOf(row.replacementCaseId ?? row.case_id) || null,
    replacementReason: String(row.replacementReason ?? row.claim_reason ?? ''),
    replacementReportedAt: row.replacementReportedAt ?? row.reported_at ?? null,
    replacementOpenedAt: row.replacementOpenedAt ?? row.opened_at ?? null,
    replacementOpenedBy: idOf(row.replacementOpenedBy ?? row.opened_by) || null,
    replacementUpdatedAt: row.replacementUpdatedAt ?? row.updated_at ?? null,
    replacementUpdatedBy: idOf(row.replacementUpdatedBy ?? row.updated_by) || null,
    replacementClosedAt: row.replacementClosedAt ?? row.closed_at ?? null,
    replacementClosedBy: idOf(row.replacementClosedBy ?? row.closed_by) || null,
    requestedResolution: String(row.requestedResolution ?? row.requested_resolution ?? ''),
    resolutionNotes: String(row.resolutionNotes ?? row.resolution_notes ?? ''),
    replacementNotes: String(row.replacementNotes ?? row.replacement_notes ?? ''),
    replacementCaseHistory: eventRows(row.replacementCaseHistory ?? row.replacement_case_history),
    createdAt: row.createdAt ?? row.created_at ?? null,
    createdBy: idOf(row.createdBy ?? row.created_by),
    updatedAt: row.updatedAt ?? row.updated_at ?? null,
    updatedBy: idOf(row.updatedBy ?? row.updated_by),
  };
}

/** Workspace compatibility reader; used only while the relational projection is incomplete. */
export function listPlacementsFromWorkspace(workspace, query) {
  const source = workspace?.workspaceData?.Placements == null ? [] : workspace.workspaceData.Placements;
  if (!Array.isArray(source)) throw new Error('Placement compatibility register is invalid.');
  const seen = new Set();
  for (const placement of source) {
    const id = idOf(placement?.id);
    if (!id || seen.has(id)) throw new Error('Placement compatibility register contains a missing or duplicate ID; reconcile legacy records before paging.');
    seen.add(id);
  }
  const needle = normalized(query?.query);
  const status = normalized(query?.status);
  const caseStatus = normalized(query?.caseStatus);
  const filtered = source.filter((placement) => {
    if (status && normalized(placement?.status) !== status) return false;
    if (caseStatus && normalized(placement?.replacementCaseStatus || 'Not applicable') !== caseStatus) return false;
    if (query?.candidateId && idOf(placement?.candidateId) !== query.candidateId) return false;
    if (query?.clientId && idOf(placement?.clientId) !== query.clientId) return false;
    if (query?.requirementId && idOf(placement?.requirementId) !== query.requirementId) return false;
    if (query?.recruiterId && idOf(placement?.recruiterId) !== query.recruiterId) return false;
    if (query?.vendorId && idOf(placement?.vendorId) !== query.vendorId) return false;
    const date = String(placement?.joiningDate || placement?.offerDate || '');
    if (query?.dateFrom && (!date || date < query.dateFrom)) return false;
    if (query?.dateTo && (!date || date > query.dateTo)) return false;
    return !needle || placementSearchText(placement).includes(needle);
  }).sort((left, right) => {
    const dateOrder = String(right?.joiningDate || right?.offerDate || '').localeCompare(String(left?.joiningDate || left?.offerDate || ''));
    if (dateOrder) return dateOrder;
    const updatedOrder = String(right?.updatedAt || '').localeCompare(String(left?.updatedAt || ''));
    return updatedOrder || idOf(left?.id).localeCompare(idOf(right?.id));
  });
  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize).map(placementListRow),
    total: filtered.length, page: query.page, pageSize: query.pageSize,
    projectionReady: false, source: 'workspace_compatibility',
  };
}

/** Validates the service-role placement RPC envelope before records reach a caller. */
export function normalizePlacementRegistryPage(data, query) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0 || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS placement registry returned an invalid page.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS placement registry returned an inconsistent compatibility marker.');
    return { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
  }
  if (data.rows.length > query.pageSize
    || (data.rows.length > 0 && data.total < query.offset + data.rows.length)
    || (data.rows.length === 0 && query.offset < data.total)) throw new Error('RecruitOS placement registry returned an invalid page size.');
  const seen = new Set();
  const rows = data.rows.map((row) => {
    const mapped = placementListRow(row);
    if (!mapped.id || !mapped.candidateId || !mapped.clientId || !ALLOWED_STATUSES.has(mapped.status)
      || !ALLOWED_CASE_STATUSES.has(mapped.replacementCaseStatus) || seen.has(mapped.id)) {
      throw new Error('RecruitOS placement registry returned an invalid or duplicate placement.');
    }
    seen.add(mapped.id);
    return mapped;
  });
  return { rows, total: data.total, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational' };
}
