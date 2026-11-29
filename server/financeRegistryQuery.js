const INVOICE_STATUSES = new Set(['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Paid', 'Overdue', 'Paid', 'Credited']);
const COLLECTION_STATUSES = new Set(['Pending', 'Partial', 'Collected', 'Overdue', 'Voided']);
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

/** Parses bounded invoice and collection register filters for the existing workspace route. */
export function parseFinanceRegistryQuery(searchParams, view) {
  if (!['invoices', 'collections'].includes(view)) return { ok: false, error: 'Finance register view is invalid.' };
  const query = text(searchParams?.get?.('q') ?? searchParams?.get?.('query'));
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Finance search text cannot exceed 120 characters.' };

  const statuses = view === 'invoices' ? INVOICE_STATUSES : COLLECTION_STATUSES;
  const status = enumParam(searchParams?.get?.('status'), statuses, view === 'invoices' ? 'Invoice status' : 'Collection status');
  if (status.error) return { ok: false, error: status.error };

  const filters = {};
  const fields = [
    ['clientId', 'Client'],
    ['invoiceId', 'Invoice'],
    ['agreementId', 'Agreement'],
    ['candidateId', 'Candidate'],
    ['ownerId', 'Collection owner ID'],
    ['owner', 'Collection owner'],
  ];
  for (const [key, label] of fields) {
    const value = text(searchParams?.get?.(key));
    if (value.length > MAX_ID_LENGTH) return { ok: false, error: label + ' filter is invalid.' };
    filters[key] = value || null;
  }
  if (view === 'invoices' && (filters.ownerId || filters.owner)) return { ok: false, error: 'Collection owner filter is not valid for invoices.' };
  if (view === 'collections' && filters.owner) return { ok: false, error: 'Collection owner name filtering is not supported; use ownerId.' };
  if (view === 'collections' && (filters.agreementId || filters.candidateId)) return { ok: false, error: 'Agreement and candidate filters are not valid for collections.' };

  const dateFrom = dateParam(searchParams?.get?.('dateFrom'), 'Finance date-from');
  if (dateFrom.error) return { ok: false, error: dateFrom.error };
  const dateTo = dateParam(searchParams?.get?.('dateTo'), 'Finance date-to');
  if (dateTo.error) return { ok: false, error: dateTo.error };
  if (dateFrom.value && dateTo.value && dateFrom.value > dateTo.value) return { ok: false, error: 'Finance date-from cannot be later than date-to.' };

  const followUpFrom = dateParam(searchParams?.get?.('followUpFrom'), 'Follow-up date-from');
  if (followUpFrom.error) return { ok: false, error: followUpFrom.error };
  const followUpTo = dateParam(searchParams?.get?.('followUpTo'), 'Follow-up date-to');
  if (followUpTo.error) return { ok: false, error: followUpTo.error };
  if (view === 'invoices' && (followUpFrom.value || followUpTo.value)) return { ok: false, error: 'Follow-up date filters are not valid for invoices.' };
  if (followUpFrom.value && followUpTo.value && followUpFrom.value > followUpTo.value) return { ok: false, error: 'Follow-up date-from cannot be later than date-to.' };

  const page = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (page.error) return { ok: false, error: page.error };
  const pageSize = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSize.error) return { ok: false, error: pageSize.error };
  const offset = (page.value - 1) * pageSize.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Finance page is outside the allowed range.' };

  return { ok: true, value: {
    view, query, status: status.value, ...filters,
    dateFrom: dateFrom.value, dateTo: dateTo.value,
    followUpFrom: followUpFrom.value, followUpTo: followUpTo.value,
    page: page.value, pageSize: pageSize.value, offset,
  } };
}

function valuesForSearch(record, view) {
  if (view === 'invoices') {
    return [
      record.id, record.invoice, record.client, record.clientId, record.candidate, record.candidateId,
      record.agreementId, record.status, record.issued, record.dueDate, record.role,
      ...(Array.isArray(record.candidateIds) ? record.candidateIds : []),
      ...(Array.isArray(record.lineItems) ? record.lineItems.flatMap((line) => [line.candidateId, line.candidate, line.description]) : []),
    ];
  }
  return [
    record.id, record.invoice, record.invoiceId, record.clientId,
    record.paymentReference, record.paymentMethod, record.followUpOwnerId,
    record.status, record.dueDate, record.followUpDate,
  ];
}

function recordMatches(record, query) {
  if (query.status && normalized(record.status) !== normalized(query.status)) return false;
  if (query.clientId && text(record.clientId) !== query.clientId) return false;
  if (query.view === 'invoices') {
    if (query.invoiceId && text(record.id) !== query.invoiceId && text(record.invoice) !== query.invoiceId) return false;
    if (query.agreementId && text(record.agreementId) !== query.agreementId) return false;
    if (query.candidateId) {
      const candidateIds = [
        ...(Array.isArray(record.candidateIds) ? record.candidateIds.map(String) : []),
        ...(Array.isArray(record.lineItems) ? record.lineItems.map((line) => String(line?.candidateId ?? '')) : []),
        text(record.candidateId),
      ];
      if (!candidateIds.includes(query.candidateId)) return false;
    }
    const date = text(record.issued || record.createdAt).slice(0, 10);
    if (query.dateFrom && (!date || date < query.dateFrom)) return false;
    if (query.dateTo && (!date || date > query.dateTo)) return false;
  } else {
    if (query.invoiceId && text(record.invoiceId) !== query.invoiceId && text(record.invoice) !== query.invoiceId) return false;
    if (query.ownerId && text(record.followUpOwnerId || record.ownerId) !== query.ownerId) return false;
    if (query.owner && normalized(record.followUpOwner) !== normalized(query.owner)) return false;
    const date = text(record.dueDate || record.receivedAt || record.createdAt).slice(0, 10);
    if (query.dateFrom && (!date || date < query.dateFrom)) return false;
    if (query.dateTo && (!date || date > query.dateTo)) return false;
    const followUpDate = text(record.followUpDate).slice(0, 10);
    if (query.followUpFrom && (!followUpDate || followUpDate < query.followUpFrom)) return false;
    if (query.followUpTo && (!followUpDate || followUpDate > query.followUpTo)) return false;
  }
  if (query.query) {
    const haystack = valuesForSearch(record, query.view).map((value) => normalized(value).replace(/[^\p{L}\p{N}]+/gu, ' ')).join(' ');
    const terms = normalized(query.query).replace(/[^\p{L}\p{N}]+/gu, ' ').split(/\s+/).filter(Boolean);
    if (!terms.length || !terms.every((term) => haystack.includes(term))) return false;
  }
  return true;
}

function compareNullableDate(left, right, direction) {
  const a = text(left);
  const b = text(right);
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return direction * a.localeCompare(b);
}

function compareFinanceRows(left, right, view) {
  if (view === 'invoices') {
    const issued = compareNullableDate(left.issued || left.createdAt, right.issued || right.createdAt, -1);
    if (issued) return issued;
  } else {
    const followUp = compareNullableDate(left.followUpDate, right.followUpDate, 1);
    if (followUp) return followUp;
    const due = compareNullableDate(left.dueDate, right.dueDate, 1);
    if (due) return due;
  }
  const updated = text(right.updatedAt).localeCompare(text(left.updatedAt));
  return updated || idOf(left).localeCompare(idOf(right));
}

/** Workspace compatibility reader; IDs are checked before any page is returned. */
export function listFinanceRegistryFromWorkspace(workspace, query) {
  const key = query?.view === 'invoices' ? 'Invoices' : query?.view === 'collections' ? 'Collections' : '';
  if (!key || !query || !Number.isInteger(query.pageSize) || !Number.isInteger(query.offset)) throw new Error('Finance registry query is invalid.');
  const source = workspace?.workspaceData?.[key] == null ? [] : workspace.workspaceData[key];
  if (!Array.isArray(source)) throw new Error('Finance compatibility register is invalid.');
  const ids = new Set();
  const invoiceNumbers = new Set();
  for (const row of source) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !idOf(row)) throw new Error('Finance compatibility register contains a missing record ID; reconcile records before paging.');
    if (ids.has(idOf(row))) throw new Error('Finance compatibility register contains duplicate record IDs; reconcile records before paging.');
    ids.add(idOf(row));
    if (query.view === 'invoices') {
      const number = normalized(row.invoice);
      if (!number || invoiceNumbers.has(number)) throw new Error('Invoice compatibility register contains a missing or duplicate invoice number; reconcile records before paging.');
      invoiceNumbers.add(number);
    } else if (row.received !== undefined && (!Number.isFinite(Number(row.received)) || Number(row.received) < 0)) {
      throw new Error('Collection compatibility register contains an invalid received amount.');
    }
  }
  const filtered = source.filter((row) => recordMatches(row, query)).sort((a, b) => compareFinanceRows(a, b, query.view));
  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the bounded page returned by the service-role finance workspace RPC. */
export function normalizeFinanceRegistryPage(data, query) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.rows)
    || !Number.isSafeInteger(data.total) || data.total < 0 || typeof data.projection_ready !== 'boolean') {
    throw new Error('RecruitOS finance registry returned an invalid page.');
  }
  if (!data.projection_ready) {
    if (data.rows.length !== 0 || data.total !== 0) throw new Error('RecruitOS finance registry returned an inconsistent compatibility marker.');
    return { rows: [], total: 0, page: query.page, pageSize: query.pageSize, projectionReady: false, source: 'workspace_compatibility' };
  }
  if (data.rows.length > query.pageSize
    || (data.rows.length > 0 && data.total < query.offset + data.rows.length)
    || (data.rows.length === 0 && query.offset < data.total)) {
    throw new Error('RecruitOS finance registry returned an invalid page size.');
  }
  const seen = new Set();
  const rows = data.rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !idOf(row) || seen.has(idOf(row))) {
      throw new Error('RecruitOS finance registry returned an invalid or duplicate record.');
    }
    if (query.view === 'invoices' && (!text(row.invoice) || !Number.isFinite(Number(row.amount)) || Number(row.amount) <= 0)) {
      throw new Error('RecruitOS invoice registry returned invalid financial facts.');
    }
    if (query.view === 'collections' && row.received !== undefined && (!Number.isFinite(Number(row.received)) || Number(row.received) < 0)) {
      throw new Error('RecruitOS collection registry returned an invalid receipt amount.');
    }
    seen.add(idOf(row));
    return row;
  });
  return { rows, total: data.total, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'normalized_finance' };
}


const FINANCE_DETAIL_FIELDS = Object.freeze({
  invoices: new Set(['id','invoice','clientId','agreementId','issued','dueDate','currency','subtotal','tax','tds','total','balance','creditBalance','status','lineItemCount','adjustmentCount','createdAt','updatedAt']),
  collections: new Set(['id','invoiceId','clientId','paymentReference','received','currency','paymentMethod','status','receivedAt','followUpOwnerId','followUpDate','createdAt','updatedAt']),
});
function validateFinanceDetailText(value, field, maximum, optional = true) {
  if (value === null || value === undefined) { if (optional) return; throw new Error('RecruitOS finance detail returned invalid ' + field + '.'); }
  if (typeof value !== 'string' || value.length > maximum || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('RecruitOS finance detail returned invalid ' + field + '.');
}
function validateFinanceDetailMoney(value, field) {
  if (value === null || value === undefined) return;
  const validNumber = typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const validString = typeof value === 'string' && /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,4})?$/.test(value);
  if (!validNumber && !validString) throw new Error('RecruitOS finance detail returned invalid ' + field + '.');
}
function validateFinanceDetailDate(value, field) {
  if (value === null || value === undefined) return;
  validateFinanceDetailText(value, field, 64);
  if (!Number.isFinite(Date.parse(value))) throw new Error('RecruitOS finance detail returned invalid ' + field + '.');
}
/** Validates one allowlisted finance record returned by the tenant-bound detail RPC. */
export function normalizeFinanceRegistryRecord(data, view, recordId) {
  const id = text(recordId);
  if (!['invoices','collections'].includes(view) || !id || id.length > MAX_ID_LENGTH || id !== recordId) throw new Error('RecruitOS finance detail query is invalid.');
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.projection_ready !== 'boolean' || !Object.prototype.hasOwnProperty.call(data,'record')) throw new Error('RecruitOS finance detail registry returned an invalid response.');
  if (!data.projection_ready) {
    if (data.record !== null) throw new Error('RecruitOS finance detail returned an inconsistent compatibility marker.');
    return { projectionReady:false, record:null };
  }
  if (data.record === null) return { projectionReady:true, record:null };
  const row=data.record;
  if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some(key=>!FINANCE_DETAIL_FIELDS[view].has(key)) || row.id !== id) throw new Error('RecruitOS finance detail registry returned an invalid or mismatched record.');
  validateFinanceDetailText(row.id,'record ID',MAX_ID_LENGTH,false);
  if (view==='invoices') {
    validateFinanceDetailText(row.invoice,'invoice number',120,false);
    for (const [key,max] of [['clientId',128],['agreementId',128],['status',64],['createdAt',64],['updatedAt',64]]) validateFinanceDetailText(row[key],key,max);
    for (const key of ['issued','dueDate']) validateFinanceDetailDate(row[key],key);
    for (const key of ['subtotal','tax','tds','total','balance','creditBalance']) validateFinanceDetailMoney(row[key],key);
    if (typeof row.currency!=='string' || !/^[A-Z]{3}$/.test(row.currency)) throw new Error('RecruitOS finance detail returned invalid currency.');
    for (const key of ['lineItemCount','adjustmentCount']) if (!Number.isSafeInteger(row[key]) || row[key]<0 || row[key]>10000) throw new Error('RecruitOS finance detail returned invalid '+key+'.');
  } else {
    for (const [key,max] of [['invoiceId',128],['clientId',128],['paymentReference',120],['paymentMethod',64],['status',64],['followUpOwnerId',128],['createdAt',64],['updatedAt',64]]) validateFinanceDetailText(row[key],key,max);
    validateFinanceDetailMoney(row.received,'received amount');
    for (const key of ['receivedAt','followUpDate']) validateFinanceDetailDate(row[key],key);
    if (typeof row.currency!=='string' || !/^[A-Z]{3}$/.test(row.currency)) throw new Error('RecruitOS finance detail returned invalid currency.');
  }
  return { projectionReady:true, record:row };
}
