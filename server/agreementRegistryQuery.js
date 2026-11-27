const ALLOWED_STATUSES = new Set(['Draft', 'Pending', 'Active', 'Expired']);
const ALLOWED_TYPES = new Set(['MSA', 'NDA', 'SOW', 'Retainer', 'Contingency', 'Contract Staffing', 'Other']);
const MAX_QUERY_LENGTH = 120;
const MAX_ID_LENGTH = 128;
const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 500_000;

const text = (value) => String(value ?? '').trim();
const normalized = (value) => text(value).toLowerCase();
const idOf = (value) => text(value?.id);

function integerParam(value, fallback, minimum, maximum, label) {
  if (value == null || value === '') return { value: fallback };
  if (!/^[0-9]+$/.test(String(value))) return { error: label + ' must be a whole number.' };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return { error: label + ' is outside the allowed range.' };
  return { value: parsed };
}

function dateParam(value, label) {
  const raw = text(value);
  if (!raw) return { value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { error: label + ' must use YYYY-MM-DD.' };
  const date = new Date(raw + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return { error: label + ' is not a valid calendar date.' };
  return { value: raw };
}

function enumParam(value, allowed, label) {
  const raw = text(value);
  if (!raw || raw.toLowerCase() === 'all') return { value: null };
  const match = [...allowed].find((item) => item.toLowerCase() === raw.toLowerCase());
  return match ? { value: match } : { error: label + ' filter is invalid.' };
}

/** Parses bounded agreement filters shared by the Node and tenant Worker APIs. */
export function parseAgreementListQuery(searchParams) {
  const query = text(searchParams?.get?.('q') ?? searchParams?.get?.('query'));
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Agreement search text cannot exceed 120 characters.' };

  const status = enumParam(searchParams?.get?.('status'), ALLOWED_STATUSES, 'Agreement status');
  if (status.error) return { ok: false, error: status.error };
  const type = enumParam(searchParams?.get?.('type'), ALLOWED_TYPES, 'Agreement type');
  if (type.error) return { ok: false, error: type.error };

  const clientId = text(searchParams?.get?.('clientId'));
  if (clientId.length > MAX_ID_LENGTH) return { ok: false, error: 'Agreement client filter is invalid.' };

  const effectiveFrom = dateParam(searchParams?.get?.('effectiveFrom'), 'Effective-from date');
  if (effectiveFrom.error) return { ok: false, error: effectiveFrom.error };
  const effectiveTo = dateParam(searchParams?.get?.('effectiveTo'), 'Effective-to date');
  if (effectiveTo.error) return { ok: false, error: effectiveTo.error };
  const expiryFrom = dateParam(searchParams?.get?.('expiryFrom'), 'Expiry-from date');
  if (expiryFrom.error) return { ok: false, error: expiryFrom.error };
  const expiryTo = dateParam(searchParams?.get?.('expiryTo'), 'Expiry-to date');
  if (expiryTo.error) return { ok: false, error: expiryTo.error };
  if (effectiveFrom.value && effectiveTo.value && effectiveFrom.value > effectiveTo.value) return { ok: false, error: 'Effective-from date cannot be later than effective-to date.' };
  if (expiryFrom.value && expiryTo.value && expiryFrom.value > expiryTo.value) return { ok: false, error: 'Expiry-from date cannot be later than expiry-to date.' };

  const page = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (page.error) return { ok: false, error: page.error };
  const pageSize = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSize.error) return { ok: false, error: pageSize.error };
  const offset = (page.value - 1) * pageSize.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Agreement page is outside the allowed range.' };

  return { ok: true, value: {
    query, status: status.value, type: type.value, clientId: clientId || null,
    effectiveFrom: effectiveFrom.value, effectiveTo: effectiveTo.value,
    expiryFrom: expiryFrom.value, expiryTo: expiryTo.value,
    page: page.value, pageSize: pageSize.value, offset,
  } };
}

function agreementSearchText(record) {
  return [
    record?.id, record?.recordCode, record?.agreement, record?.name, record?.type,
    record?.client, record?.clientId, record?.feeModel, record?.paymentTerms,
    record?.noticePeriod, record?.currency,
  ].map(normalized).join(' ');
}

function numeric(value) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function agreementListRow(record) {
  const versions = Array.isArray(record?.versions) ? record.versions : [];
  const events = Array.isArray(record?.events) ? record.events : Array.isArray(record?.history) ? record.history : [];
  return {
    id: idOf(record),
    recordCode: text(record?.recordCode),
    clientId: text(record?.clientId) || null,
    client: text(record?.client || record?.clientNameSnapshot),
    agreement: text(record?.agreement || record?.name),
    type: text(record?.type),
    status: text(record?.status || 'Draft'),
    feeModel: text(record?.feeModel),
    feeRate: numeric(record?.feeRate),
    fixedFee: numeric(record?.fixedFee),
    retainerAmount: numeric(record?.retainerAmount),
    shortlistAmount: numeric(record?.shortlistAmount),
    completionAmount: numeric(record?.completionAmount),
    staffingRate: numeric(record?.staffingRate),
    staffingUnit: text(record?.staffingUnit),
    paymentTerms: text(record?.paymentTerms),
    replacementDays: numeric(record?.replacementDays),
    noticePeriod: text(record?.noticePeriod),
    startDate: text(record?.startDate || record?.effectiveDate) || null,
    endDate: text(record?.endDate || record?.expiryDate) || null,
    value: numeric(record?.value),
    currency: text(record?.currency || 'INR').toUpperCase(),
    currentVersion: Number.isSafeInteger(Number(record?.currentVersion)) && Number(record.currentVersion) >= 1 ? Number(record.currentVersion) : 1,
    approvedAt: record?.approvedAt || null,
    approvedById: text(record?.approvedById || record?.approvedBy) || null,
    createdAt: record?.createdAt || null,
    createdBy: text(record?.createdBy) || null,
    updatedAt: record?.updatedAt || null,
    updatedBy: text(record?.updatedBy) || null,
    versionCount: Number.isSafeInteger(Number(record?.versionCount)) ? Number(record.versionCount) : versions.length,
    eventCount: Number.isSafeInteger(Number(record?.eventCount)) ? Number(record.eventCount) : events.length,
    latestEventAt: record?.latestEventAt || events[0]?.occurredAt || null,
    documentAssetId: text(record?.documentAssetId) || null,
  };
}

function compareAgreements(left, right) {
  const updated = text(right?.updatedAt).localeCompare(text(left?.updatedAt));
  return updated || idOf(left).localeCompare(idOf(right));
}

/** Full-register compatibility reader; it rejects ambiguous IDs/codes before returning any page. */
export function listAgreementsFromWorkspace(workspace, query) {
  const raw = workspace?.workspaceData?.Agreements;
  const source = raw == null ? [] : raw;
  if (!Array.isArray(source)) throw new Error('Agreement compatibility register is invalid.');

  const ids = new Set();
  const codes = new Set();
  for (const record of source) {
    if (!record || typeof record !== 'object' || Array.isArray(record) || !idOf(record) || ids.has(idOf(record))) {
      throw new Error('Agreement compatibility register contains a missing or duplicate ID; reconcile records before paging.');
    }
    if (!text(record.agreement || record.name) || !text(record.clientId)
      || !ALLOWED_TYPES.has(text(record.type))
      || !ALLOWED_STATUSES.has(text(record.status || 'Draft'))
      || !/^[A-Z]{3}$/.test(text(record.currency || 'INR').toUpperCase())) {
      throw new Error('Agreement compatibility register contains an invalid client, type, status or currency; reconcile records before paging.');
    }
    ids.add(idOf(record));
    const code = normalized(record.recordCode);
    if (code && codes.has(code)) throw new Error('Agreement compatibility register contains duplicate agreement codes; reconcile records before paging.');
    if (code) codes.add(code);
  }

  const terms = normalized(query?.query).split(/\s+/).filter(Boolean);
  const filtered = source.filter((record) => {
    if (query?.status && normalized(record.status || 'Draft') !== normalized(query.status)) return false;
    if (query?.type && normalized(record.type) !== normalized(query.type)) return false;
    if (query?.clientId && text(record.clientId) !== query.clientId) return false;
    const effective = text(record.startDate || record.effectiveDate).slice(0, 10);
    const expiry = text(record.endDate || record.expiryDate).slice(0, 10);
    if (query?.effectiveFrom && (!effective || effective < query.effectiveFrom)) return false;
    if (query?.effectiveTo && (!effective || effective > query.effectiveTo)) return false;
    if (query?.expiryFrom && (!expiry || expiry < query.expiryFrom)) return false;
    if (query?.expiryTo && (!expiry || expiry > query.expiryTo)) return false;
    const haystack = agreementSearchText(record);
    return terms.every((term) => haystack.includes(term));
  }).sort(compareAgreements);

  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize).map(agreementListRow),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the bounded page returned by the service-role agreement registry RPC. */
export function normalizeAgreementRegistryPage(data, query) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0 || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS agreement registry returned an invalid page.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS agreement registry returned an inconsistent compatibility marker.');
    return { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
  }
  if (data.rows.length > query.pageSize
    || (data.rows.length > 0 && data.total < query.offset + data.rows.length)
    || (data.rows.length === 0 && query.offset < data.total)) {
    throw new Error('RecruitOS agreement registry returned an invalid page size.');
  }

  const rows = data.rows.map((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)
      || !idOf(record) || !ALLOWED_STATUSES.has(record.status) || !ALLOWED_TYPES.has(record.type)
      || typeof record.agreement !== 'string' || !record.agreement.trim()
      || !/^[A-Z]{3}$/.test(String(record.currency || ''))
      || !Number.isSafeInteger(record.currentVersion) || record.currentVersion < 1) {
      throw new Error('RecruitOS agreement registry returned an invalid agreement row.');
    }
    for (const field of ['feeRate', 'fixedFee', 'retainerAmount', 'shortlistAmount', 'completionAmount', 'staffingRate', 'value', 'replacementDays', 'versionCount', 'eventCount']) {
      if (record[field] != null && (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0)) {
        throw new Error('RecruitOS agreement registry returned invalid commercial or history values.');
      }
    }
    if (Number(record.feeRate || 0) > 100 || Number(record.replacementDays || 0) > 3650
      || !Number.isSafeInteger(Number(record.versionCount || 0))
      || !Number.isSafeInteger(Number(record.eventCount || 0))) {
      throw new Error('RecruitOS agreement registry returned out-of-range commercial or history values.');
    }
    return agreementListRow(record);
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error('RecruitOS agreement registry returned duplicate agreement IDs.');
  return { rows, total: data.total, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational' };
}




export const MAX_AGREEMENT_EXPORT_ROWS = 5000;

export function parseAgreementExportQuery(searchParams) {
  if (searchParams?.has?.('page') || searchParams?.has?.('pageSize')) return { ok: false, error: 'Agreement CSV export does not accept pagination controls.' };
  const parsed = parseAgreementListQuery(searchParams);
  if (!parsed.ok) return parsed;
  return { ok: true, value: { ...parsed.value, maxRows: MAX_AGREEMENT_EXPORT_ROWS } };
}

export function normalizeAgreementRegistryExport(data, maxRows = MAX_AGREEMENT_EXPORT_ROWS) {
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > MAX_AGREEMENT_EXPORT_ROWS
    || !data || typeof data !== 'object' || Array.isArray(data)
    || !Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total < 0
    || typeof data.projection_ready !== 'boolean' || typeof data.too_many !== 'boolean') throw new Error('RecruitOS agreement registry export returned an invalid result.');
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0 || data.too_many) throw new Error('RecruitOS agreement registry export returned an inconsistent compatibility marker.');
    return { rows: [], total: 0, projectionReady: false, tooMany: false, source: 'workspace_compatibility' };
  }
  if (data.too_many) {
    if (data.rows.length !== 0 || data.total <= maxRows) throw new Error('RecruitOS agreement registry export returned an inconsistent size-limit marker.');
    return { rows: [], total: data.total, projectionReady: true, tooMany: true, source: 'relational' };
  }
  if (data.total > maxRows || data.rows.length !== data.total) throw new Error('RecruitOS agreement registry export is incomplete or exceeds the configured limit.');
  const page = normalizeAgreementRegistryPage(data, { page: 1, pageSize: maxRows, offset: 0 });
  return { ...page, tooMany: false };
}

export function exportAgreementsFromWorkspace(workspace, query = {}) {
  const maxRows = Number(query.maxRows ?? MAX_AGREEMENT_EXPORT_ROWS);
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > MAX_AGREEMENT_EXPORT_ROWS) throw new Error('Agreement export size limit is invalid.');
  if (!workspace || typeof workspace !== 'object' || !workspace.workspaceData || typeof workspace.workspaceData !== 'object'
    || !Array.isArray(workspace.workspaceData.Agreements)) throw new Error('Agreement compatibility register is unavailable; refusing to export an unverified empty register.');
  const result = listAgreementsFromWorkspace(workspace, { ...query, page: 1, pageSize: maxRows + 1, offset: 0 });
  if (result.total > maxRows) return { rows: [], total: result.total, projectionReady: false, tooMany: true, source: 'workspace_compatibility' };
  return { rows: result.rows, total: result.total, projectionReady: false, tooMany: false, source: 'workspace_compatibility' };
}
