const VIEWS = Object.freeze({
  recruiters: { store: 'Recruiters', keys: ['id', 'recruiterCode', 'status', 'specialties', 'target', 'createdAt', 'updatedAt'] },
  vendors: { store: 'Vendors', keys: ['id', 'vendorCode', 'companyName', 'status', 'specialty', 'commissionPercent', 'createdAt', 'updatedAt'] },
});
const MAX_QUERY_LENGTH = 120;
const MAX_ID_LENGTH = 128;
const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 500_000;
const text = (value) => String(value ?? '').trim();
const lower = (value) => text(value).toLowerCase();

function integerParam(value, fallback, minimum, maximum, label) {
  if (value == null || value === '') return { value: fallback };
  if (!/^[0-9]+$/.test(String(value))) return { error: label + ' must be a whole number.' };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return { error: label + ' is outside the allowed range.' };
  return { value: parsed };
}

function normalizeSpecialties(value) {
  if (value == null) return [];
  const values = Array.isArray(value) ? value : typeof value === 'string' ? [value] : null;
  if (!values || values.length > 40 || values.some((item) => typeof item !== 'string' || item.trim().length > 64)) {
    throw new Error('Partner registry contains invalid specialties.');
  }
  return [...new Set(values.map((item) => item.trim()).filter(Boolean))];
}

function normalizePartnerRow(row, view, strict = false) {
  const definition = VIEWS[view];
  if (!definition || !row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Partner registry contains an invalid record.');
  if (strict && Object.keys(row).some((key) => !definition.keys.includes(key))) throw new Error('Partner registry returned a field outside the public projection.');
  const id = text(row.id);
  const status = text(row.status);
  if (!id || id.length > MAX_ID_LENGTH || status.length > 64) throw new Error('Partner registry contains an invalid record identity or status.');
  const createdAt = row.createdAt == null ? null : text(row.createdAt);
  const updatedAt = row.updatedAt == null ? null : text(row.updatedAt);
  if ((createdAt && !Number.isFinite(Date.parse(createdAt))) || (updatedAt && !Number.isFinite(Date.parse(updatedAt)))) {
    throw new Error('Partner registry contains an invalid timestamp.');
  }
  if (view === 'recruiters') {
    const recruiterCode = text(row.recruiterCode ?? row.recordCode ?? row.code);
    const specialties = normalizeSpecialties(row.specialties);
    const target = row.target == null ? null : row.target;
    if (recruiterCode.length > 64 || (target !== null
      && !(['string', 'number'].includes(typeof target) && String(target).length <= 80
        && (typeof target !== 'number' || Number.isFinite(target))))) {
      throw new Error('Recruiter registry contains invalid public fields.');
    }
    return { id, recruiterCode, status, specialties, target, createdAt, updatedAt };
  }
  const vendorCode = text(row.vendorCode ?? row.recordCode ?? row.code);
  const companyName = text(row.companyName ?? row.company);
  const specialty = text(row.specialty);
  const commissionPercent = row.commissionPercent == null || row.commissionPercent === '' ? null : Number(row.commissionPercent);
  if (vendorCode.length > 64 || companyName.length > 180 || specialty.length > 120
    || (commissionPercent !== null && (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100))) {
    throw new Error('Vendor registry contains invalid public fields.');
  }
  return { id, vendorCode, companyName, status, specialty, commissionPercent, createdAt, updatedAt };
}

function searchableValues(row, view) {
  return view === 'recruiters'
    ? [row.id, row.recruiterCode, row.status, ...row.specialties, row.target]
    : [row.id, row.vendorCode, row.companyName, row.status, row.specialty, row.commissionPercent];
}
function matchesQuery(row, query, view) {
  if (!query) return true;
  const haystack = searchableValues(row, view).map(lower).join(' ');
  const terms = lower(query).split(/\s+/).filter(Boolean);
  return terms.length > 0 && terms.every((term) => haystack.includes(term));
}

/** Parses bounded recruiter/vendor filters. Search is restricted to non-contact fields. */
export function parsePartnerRegistryQuery(searchParams, view) {
  if (!Object.prototype.hasOwnProperty.call(VIEWS, view)) return { ok: false, error: 'Partner registry view is invalid.' };
  const query = text(searchParams?.get?.('q'));
  const status = text(searchParams?.get?.('status'));
  if (query.length > MAX_QUERY_LENGTH || status.length > 64) return { ok: false, error: 'Partner registry filter exceeds its length limit.' };
  const page = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (page.error) return { ok: false, error: page.error };
  const pageSize = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSize.error) return { ok: false, error: pageSize.error };
  const offset = (page.value - 1) * pageSize.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Partner registry page is outside the allowed range.' };
  return { ok: true, value: { view, query, status: status || null, page: page.value, pageSize: pageSize.value, offset } };
}

/** Compatibility reader used only after an explicit empty projection_ready=false marker. */
export function listPartnerRegistryFromWorkspace(workspace, query) {
  const definition = VIEWS[query?.view];
  if (!definition || !workspace || typeof workspace !== 'object' || Array.isArray(workspace)) throw new Error('Partner compatibility workspace is invalid.');
  const records = workspace.workspaceData?.[definition.store];
  if (!Array.isArray(records)) throw new Error('Partner compatibility register is unavailable.');
  const ids = new Set();
  const codes = new Set();
  const rows = records.map((record) => normalizePartnerRow(record, query.view));
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error('Partner compatibility register contains duplicate IDs.');
    ids.add(row.id);
    const code = query.view === 'recruiters' ? row.recruiterCode : row.vendorCode;
    if (code) {
      const key = lower(code);
      if (codes.has(key)) throw new Error('Partner compatibility register contains duplicate codes.');
      codes.add(key);
    }
  }
  const filtered = rows.filter((row) => (!query.status || lower(row.status) === lower(query.status))
    && matchesQuery(row, query.query, query.view));
  filtered.sort((left, right) => text(right.updatedAt).localeCompare(text(left.updatedAt)) || left.id.localeCompare(right.id));
  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize), total: filtered.length,
    page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility',
  };
}

/** Validates the database projection and rejects accidental contact/PII columns. */
export function normalizePartnerRegistryPage(result, query) {
  if (!result || typeof result !== 'object' || Array.isArray(result)
    || typeof result.projection_ready !== 'boolean' || !Array.isArray(result.rows)
    || !Number.isSafeInteger(result.total) || result.total < 0) throw new Error('Partner registry returned an invalid page.');
  if (!result.projection_ready) {
    if (result.rows.length !== 0 || result.total !== 0) throw new Error('Partner registry returned an inconsistent compatibility marker.');
    return { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
  }
  if (result.rows.length > query.pageSize || result.total < result.rows.length) throw new Error('Partner registry returned an invalid page size.');
  const ids = new Set();
  const codes = new Set();
  const rows = result.rows.map((row) => normalizePartnerRow(row, query.view, true));
  for (const row of rows) {
    if (ids.has(row.id)) throw new Error('Partner registry returned duplicate IDs.');
    ids.add(row.id);
    const code = query.view === 'recruiters' ? row.recruiterCode : row.vendorCode;
    if (code) {
      const key = lower(code);
      if (codes.has(key)) throw new Error('Partner registry returned duplicate codes.');
      codes.add(key);
    }
  }
  return { rows, total: result.total, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational' };
}

/** Normalizes a single bounded recruiter/vendor detail RPC response. */
export function normalizePartnerRegistryRecord(result, view, expectedRecordId) {
  if (!Object.prototype.hasOwnProperty.call(VIEWS, view)) throw new Error('Partner registry view is invalid.');
  const page = normalizePartnerRegistryPage(result, { view, page: 1, pageSize: 1 });
  if (!page.projectionReady) return { record: null, projectionReady: false, source: page.source };
  if (page.total !== page.rows.length || page.rows.length > 1) {
    throw new Error('Partner detail RPC returned an inconsistent record count.');
  }
  const expectedId = text(expectedRecordId);
  if (!expectedId || (page.rows[0] && page.rows[0].id !== expectedId)) {
    throw new Error('Partner detail RPC returned a mismatched record ID.');
  }
  return { record: page.rows[0] || null, projectionReady: true, source: page.source };
}
