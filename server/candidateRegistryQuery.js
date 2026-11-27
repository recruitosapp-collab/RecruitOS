const ALLOWED_STATUSES = new Set(['Sourced', 'Screening', 'Interview', 'Offered', 'Placed', 'Rejected']);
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
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    return { error: label + ' is outside the allowed range.' };
  }
  return { value: parsed };
}

/** Parses bounded candidate list filters shared by Node and the tenant Worker API. */
export function parseCandidateListQuery(searchParams) {
  const query = String(searchParams?.get?.('q') ?? '').trim();
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Candidate search text cannot exceed 120 characters.' };

  const rawStatus = String(searchParams?.get?.('status') ?? '').trim();
  const status = !rawStatus || rawStatus === 'All' ? null : [...ALLOWED_STATUSES].find((item) => item.toLowerCase() === rawStatus.toLowerCase());
  if (rawStatus && rawStatus !== 'All' && !status) return { ok: false, error: 'Candidate status filter is invalid.' };

  const pageResult = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (pageResult.error) return { ok: false, error: pageResult.error };
  const pageSizeResult = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSizeResult.error) return { ok: false, error: pageSizeResult.error };

  const recruiterId = idOf(searchParams?.get?.('recruiterId'));
  const vendorId = idOf(searchParams?.get?.('vendorId'));
  if (recruiterId.length > MAX_ID_LENGTH || vendorId.length > MAX_ID_LENGTH) {
    return { ok: false, error: 'Candidate ownership filter is invalid.' };
  }
  const offset = (pageResult.value - 1) * pageSizeResult.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Candidate page is outside the allowed range.' };

  return {
    ok: true,
    value: {
      query,
      status,
      recruiterId: recruiterId || null,
      vendorId: vendorId || null,
      page: pageResult.value,
      pageSize: pageSizeResult.value,
      offset,
    },
  };
}

function candidateSearchText(candidate) {
  const skills = Array.isArray(candidate?.skills) ? candidate.skills : String(candidate?.skills || '').split(',');
  return [
    candidate?.id, candidate?.recordCode, candidate?.name, candidate?.role, candidate?.email,
    candidate?.phone, candidate?.location, candidate?.experience, candidate?.recruiter,
    candidate?.vendorName, candidate?.source, ...skills,
  ].map(normalized).join('\n');
}

function candidateListRow(candidate) {
  return {
    id: idOf(candidate?.id),
    recordCode: String(candidate?.recordCode || ''),
    name: String(candidate?.name || ''),
    role: String(candidate?.role || ''),
    email: String(candidate?.email || ''),
    phone: String(candidate?.phone || ''),
    location: String(candidate?.location || ''),
    experience: String(candidate?.experience || ''),
    status: String(candidate?.status || 'Sourced'),
    source: String(candidate?.source || 'Direct'),
    recruiterId: idOf(candidate?.recruiterId) || null,
    recruiter: String(candidate?.recruiter || ''),
    vendorId: idOf(candidate?.vendorId) || null,
    vendorName: String(candidate?.vendorName || ''),
    skills: Array.isArray(candidate?.skills) ? candidate.skills.map((item) => String(item || '')).filter(Boolean) : [],
    needsReview: candidate?.needsReview === true,
    createdAt: candidate?.createdAt || null,
    updatedAt: candidate?.updatedAt || null,
  };
}

/** Local JSON compatibility reader; it returns the same bounded summary contract as the relational RPC. */
export function listCandidatesFromWorkspace(workspace, query) {
  const source = Array.isArray(workspace?.candidates) ? workspace.candidates : [];
  const candidateIds = new Set();
  for (const candidate of source) {
    const candidateId = idOf(candidate?.id);
    if (!candidateId || candidateIds.has(candidateId)) {
      throw new Error('Candidate compatibility register contains a missing or duplicate ID; reconcile legacy records before paging.');
    }
    candidateIds.add(candidateId);
  }
  const needle = normalized(query?.query);
  const status = normalized(query?.status);
  const filtered = source.filter((candidate) => {
    if (status && normalized(candidate?.status || 'Sourced') !== status) return false;
    if (query?.recruiterId && idOf(candidate?.recruiterId) !== query.recruiterId) return false;
    if (query?.vendorId && idOf(candidate?.vendorId) !== query.vendorId) return false;
    return !needle || candidateSearchText(candidate).includes(needle);
  }).sort((left, right) => {
    const leftTime = Date.parse(left?.createdAt || '');
    const rightTime = Date.parse(right?.createdAt || '');
    const a = Number.isFinite(leftTime) ? leftTime : null;
    const b = Number.isFinite(rightTime) ? rightTime : null;
    if (a !== b) {
      if (a == null) return 1;
      if (b == null) return -1;
      return b - a;
    }
    return idOf(left?.id).localeCompare(idOf(right?.id));
  });

  const rows = filtered.slice(query.offset, query.offset + query.pageSize).map(candidateListRow);
  if (rows.some((row) => !row.id)) {
    throw new Error('Candidate compatibility register contains a record without an ID; reconcile the legacy record before paging.');
  }
  return {
    rows,
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the service-role RPC envelope before a page reaches the UI. */
export function normalizeCandidateRegistryPage(data, query) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS candidate registry returned an invalid page.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS candidate registry returned an inconsistent compatibility marker.');
    return {
      rows: [],
      total: 0,
      page: query.page,
      pageSize: query.pageSize,
      projectionReady: false,
      source: 'workspace_compatibility',
    };
  }
  if (data.rows.length > query.pageSize || (data.rows.length > 0 && data.total < query.offset + data.rows.length)) {
    throw new Error('RecruitOS candidate registry returned an invalid page size.');
  }
  const rows = data.rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || !idOf(row.id) || typeof row.name !== 'string' || typeof row.status !== 'string'
      || !ALLOWED_STATUSES.has(row.status)) {
      throw new Error('RecruitOS candidate registry returned an invalid candidate row.');
    }
    return candidateListRow(row);
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) {
    throw new Error('RecruitOS candidate registry returned duplicate candidate IDs.');
  }
  return {
    rows,
    total: data.total,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: true,
    source: 'relational',
  };
}
