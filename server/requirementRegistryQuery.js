const ALLOWED_STATUSES = new Set([
  'Active', 'Open', 'In Progress', 'Candidates Submitted', 'Interview',
  'Offer', 'On Hold', 'Filled', 'Closed', 'Cancelled',
]);
const ALLOWED_PRIORITIES = new Set(['High', 'Medium', 'Low']);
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

function dateParam(value, label) {
  const text = String(value ?? '').trim();
  if (!text) return { value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { error: label + ' must use YYYY-MM-DD.' };
  const parsed = new Date(text + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    return { error: label + ' is not a valid calendar date.' };
  }
  return { value: text };
}

/** Parses bounded requirement filters shared by the Node and tenant Worker APIs. */
export function parseRequirementListQuery(searchParams) {
  const query = String(searchParams?.get?.('q') ?? '').trim();
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Requirement search text cannot exceed 120 characters.' };

  const rawStatus = String(searchParams?.get?.('status') ?? '').trim();
  const status = !rawStatus || rawStatus === 'All'
    ? null
    : [...ALLOWED_STATUSES].find((item) => item.toLowerCase() === rawStatus.toLowerCase());
  if (rawStatus && rawStatus !== 'All' && !status) return { ok: false, error: 'Requirement status filter is invalid.' };

  const rawPriority = String(searchParams?.get?.('priority') ?? '').trim();
  const priority = !rawPriority || rawPriority === 'All'
    ? null
    : [...ALLOWED_PRIORITIES].find((item) => item.toLowerCase() === rawPriority.toLowerCase());
  if (rawPriority && rawPriority !== 'All' && !priority) return { ok: false, error: 'Requirement priority filter is invalid.' };

  const pageResult = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (pageResult.error) return { ok: false, error: pageResult.error };
  const pageSizeResult = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSizeResult.error) return { ok: false, error: pageSizeResult.error };

  const clientId = idOf(searchParams?.get?.('clientId'));
  const recruiterId = idOf(searchParams?.get?.('recruiterId'));
  const accountManagerId = idOf(searchParams?.get?.('accountManagerId'));
  if ([clientId, recruiterId, accountManagerId].some((value) => value.length > MAX_ID_LENGTH)) {
    return { ok: false, error: 'Requirement ownership filter is invalid.' };
  }

  const dueFrom = dateParam(searchParams?.get?.('dueFrom'), 'Due-from date');
  if (dueFrom.error) return { ok: false, error: dueFrom.error };
  const dueTo = dateParam(searchParams?.get?.('dueTo'), 'Due-to date');
  if (dueTo.error) return { ok: false, error: dueTo.error };
  if (dueFrom.value && dueTo.value && dueFrom.value > dueTo.value) {
    return { ok: false, error: 'Due-from date cannot be later than due-to date.' };
  }

  const offset = (pageResult.value - 1) * pageSizeResult.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Requirement page is outside the allowed range.' };

  return {
    ok: true,
    value: {
      query,
      status,
      priority,
      clientId: clientId || null,
      recruiterId: recruiterId || null,
      accountManagerId: accountManagerId || null,
      dueFrom: dueFrom.value,
      dueTo: dueTo.value,
      page: pageResult.value,
      pageSize: pageSizeResult.value,
      offset,
    },
  };
}

function requirementSearchText(requirement) {
  const skills = Array.isArray(requirement?.skills) ? requirement.skills : String(requirement?.skills || '').split(',');
  return [
    requirement?.id, requirement?.recordCode, requirement?.role, requirement?.title,
    requirement?.client, requirement?.location, requirement?.description,
    requirement?.recruiter, requirement?.accountManager, ...skills,
  ].map(normalized).join('\n');
}

function countOf(value) {
  const count = Number(value ?? 0);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

function requirementListRow(requirement) {
  const role = String(requirement?.role || requirement?.title || '');
  return {
    id: idOf(requirement?.id),
    recordCode: String(requirement?.recordCode || ''),
    clientId: idOf(requirement?.clientId) || null,
    client: String(requirement?.client || ''),
    agreementId: idOf(requirement?.agreementId) || null,
    agreementVersion: Number.isInteger(requirement?.agreementVersion) ? requirement.agreementVersion : null,
    agreementName: String(requirement?.agreementName || ''),
    role,
    title: role,
    status: String(requirement?.status || 'Active'),
    priority: String(requirement?.priority || 'Medium'),
    location: String(requirement?.location || ''),
    openings: Number.isSafeInteger(Number(requirement?.openings)) ? Number(requirement.openings) : 1,
    skills: Array.isArray(requirement?.skills) ? requirement.skills.map((item) => String(item || '')).filter(Boolean) : [],
    minExperience: Number(requirement?.minExperience || 0),
    maxExperience: Number(requirement?.maxExperience || 0),
    salaryMin: String(requirement?.salaryMin ?? ''),
    salaryMax: String(requirement?.salaryMax ?? ''),
    salaryMinMinor: requirement?.salaryMinMinor == null ? null : String(requirement.salaryMinMinor),
    salaryMaxMinor: requirement?.salaryMaxMinor == null ? null : String(requirement.salaryMaxMinor),
    currency: String(requirement?.currency || 'INR'),
    billingTerms: String(requirement?.billingTerms || ''),
    tatDays: Number.isSafeInteger(Number(requirement?.tatDays)) ? Number(requirement.tatDays) : 0,
    dueDate: requirement?.dueDate || null,
    recruiterId: idOf(requirement?.recruiterId) || null,
    recruiter: String(requirement?.recruiter || ''),
    accountManagerId: idOf(requirement?.accountManagerId) || null,
    accountManager: String(requirement?.accountManager || ''),
    candidateSubmissionCount: countOf(requirement?.candidateSubmissionCount),
    interviewCount: countOf(requirement?.interviewCount),
    createdAt: requirement?.createdAt || null,
    updatedAt: requirement?.updatedAt || null,
  };
}

/** Local JSON compatibility reader; it returns the same bounded summary contract as the relational RPC. */
export function listRequirementsFromWorkspace(workspace, query) {
  const raw = workspace?.requirements;
  const source = raw == null ? [] : raw;
  if (!Array.isArray(source)) throw new Error('Requirement compatibility register is invalid.');

  const seen = new Set();
  for (const requirement of source) {
    const id = idOf(requirement?.id);
    if (!id || seen.has(id)) {
      throw new Error('Requirement compatibility register contains a missing or duplicate ID; reconcile legacy records before paging.');
    }
    seen.add(id);
  }

  const needle = normalized(query?.query);
  const status = normalized(query?.status);
  const priority = normalized(query?.priority);
  const filtered = source.filter((requirement) => {
    if (status && normalized(requirement?.status || 'Active') !== status) return false;
    if (priority && normalized(requirement?.priority || 'Medium') !== priority) return false;
    if (query?.clientId && idOf(requirement?.clientId) !== query.clientId) return false;
    if (query?.recruiterId && idOf(requirement?.recruiterId) !== query.recruiterId) return false;
    if (query?.accountManagerId && idOf(requirement?.accountManagerId) !== query.accountManagerId) return false;
    const dueDate = String(requirement?.dueDate || '');
    if (query?.dueFrom && (!dueDate || dueDate < query.dueFrom)) return false;
    if (query?.dueTo && (!dueDate || dueDate > query.dueTo)) return false;
    return !needle || requirementSearchText(requirement).includes(needle);
  }).sort((left, right) => {
    const leftTime = Date.parse(left?.updatedAt || left?.createdAt || '');
    const rightTime = Date.parse(right?.updatedAt || right?.createdAt || '');
    const a = Number.isFinite(leftTime) ? leftTime : null;
    const b = Number.isFinite(rightTime) ? rightTime : null;
    if (a !== b) {
      if (a == null) return 1;
      if (b == null) return -1;
      return b - a;
    }
    return idOf(left?.id).localeCompare(idOf(right?.id));
  });

  const rows = filtered.slice(query.offset, query.offset + query.pageSize).map(requirementListRow);
  return {
    rows,
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the service-role RPC envelope before a requirement page reaches the UI. */
export function normalizeRequirementRegistryPage(data, query) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS requirement registry returned an invalid page.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS requirement registry returned an inconsistent compatibility marker.');
    return {
      rows: [],
      total: 0,
      page: query.page,
      pageSize: query.pageSize,
      projectionReady: false,
      source: 'workspace_compatibility',
    };
  }
  if (data.rows.length > query.pageSize
    || (data.rows.length > 0 && data.total < query.offset + data.rows.length)
    || (data.rows.length === 0 && query.offset < data.total)) {
    throw new Error('RecruitOS requirement registry returned an invalid page size.');
  }

  const rows = data.rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || !idOf(row.id) || typeof (row.role || row.title) !== 'string'
      || !ALLOWED_STATUSES.has(row.status) || !ALLOWED_PRIORITIES.has(row.priority)
      || !Array.isArray(row.skills) || row.skills.length > 100
      || !row.skills.every((skill) => typeof skill === 'string' && skill.trim().length > 0 && skill.length <= 80)) {
      throw new Error('RecruitOS requirement registry returned an invalid requirement row.');
    }
    if (row.dueDate != null && row.dueDate !== '' && !dateParam(row.dueDate, 'Due date').value) {
      throw new Error('RecruitOS requirement registry returned an invalid due date.');
    }
    for (const field of ['candidateSubmissionCount', 'interviewCount']) {
      if (row[field] != null && (!Number.isSafeInteger(row[field]) || row[field] < 0)) {
        throw new Error('RecruitOS requirement registry returned an invalid workflow count.');
      }
    }
    return requirementListRow(row);
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) {
    throw new Error('RecruitOS requirement registry returned duplicate requirement IDs.');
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
