const ALLOWED_STATUSES = new Set(['Lead', 'Active', 'Paused', 'Inactive']);
const ALLOWED_LEAD_STAGES = new Set([
  'New', 'Contacted', 'Meeting Scheduled', 'Qualified', 'Proposal Sent',
  'Requirements Shared', 'Negotiation', 'Agreement Signed', 'Converted', 'Lost',
]);
const MAX_QUERY_LENGTH = 120;
const MAX_ID_LENGTH = 128;
const MAX_PAGE_SIZE = 50;
const MAX_OFFSET = 500_000;

const text = (value) => String(value ?? '').trim();
const normalized = (value) => text(value).toLowerCase();
const idOf = (row) => text(row?.id ?? row?.client_id);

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
  const parsed = new Date(raw + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) return { error: label + ' is not a valid calendar date.' };
  return { value: raw };
}

function enumParam(value, allowed, label) {
  const raw = text(value);
  if (!raw || raw.toLowerCase() === 'all') return { value: null };
  const match = [...allowed].find((item) => item.toLowerCase() === raw.toLowerCase());
  return match ? { value: match } : { error: label + ' filter is invalid.' };
}

/** Parses bounded, non-contact Client CRM list filters shared by Node and Worker APIs. */
export function parseClientListQuery(searchParams) {
  const query = text(searchParams?.get?.('q'));
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, error: 'Client search text cannot exceed 120 characters.' };

  const status = enumParam(searchParams?.get?.('status'), ALLOWED_STATUSES, 'Client status');
  if (status.error) return { ok: false, error: status.error };
  const leadStage = enumParam(searchParams?.get?.('leadStage'), ALLOWED_LEAD_STAGES, 'Client lead stage');
  if (leadStage.error) return { ok: false, error: leadStage.error };

  const ownerId = text(searchParams?.get?.('ownerId'));
  if (ownerId.length > MAX_ID_LENGTH) return { ok: false, error: 'Client owner filter is invalid.' };

  const followUpFrom = dateParam(searchParams?.get?.('followUpFrom'), 'Client follow-up-from date');
  if (followUpFrom.error) return { ok: false, error: followUpFrom.error };
  const followUpTo = dateParam(searchParams?.get?.('followUpTo'), 'Client follow-up-to date');
  if (followUpTo.error) return { ok: false, error: followUpTo.error };
  if (followUpFrom.value && followUpTo.value && followUpFrom.value > followUpTo.value) {
    return { ok: false, error: 'Client follow-up-from date cannot be later than follow-up-to date.' };
  }

  const page = integerParam(searchParams?.get?.('page'), 1, 1, 10_000, 'Page');
  if (page.error) return { ok: false, error: page.error };
  const pageSize = integerParam(searchParams?.get?.('pageSize'), 25, 1, MAX_PAGE_SIZE, 'Page size');
  if (pageSize.error) return { ok: false, error: pageSize.error };
  const offset = (page.value - 1) * pageSize.value;
  if (!Number.isSafeInteger(offset) || offset > MAX_OFFSET) return { ok: false, error: 'Client page is outside the allowed range.' };

  return { ok: true, value: {
    query, status: status.value, leadStage: leadStage.value, ownerId: ownerId || null,
    followUpFrom: followUpFrom.value, followUpTo: followUpTo.value,
    page: page.value, pageSize: pageSize.value, offset,
  } };
}

function clientSearchText(client) {
  // Deliberately excludes contact name/email/phone, GSTIN, billing address and notes.
  return [
    client?.id, client?.clientCode, client?.recordCode, client?.companyName, client?.company,
    client?.name, client?.industry, client?.companySize, client?.city, client?.status,
    client?.leadStage, client?.pipelineStage, client?.ownerId, client?.source,
  ].map(normalized).join(' ');
}

function clientListRow(source) {
  const row = source && typeof source === 'object' && !Array.isArray(source) ? source : {};
  const companyName = text(row.companyName ?? row.company_name ?? row.company ?? row.name);
  return {
    id: idOf(row),
    clientCode: text(row.clientCode ?? row.client_code ?? row.recordCode),
    companyName,
    name: text(row.name) || companyName,
    industry: text(row.industry),
    companySize: text(row.companySize ?? row.company_size),
    status: text(row.status),
    pipelineStage: text(row.pipelineStage ?? row.leadStage ?? row.lead_stage),
    ownerId: text(row.ownerId ?? row.owner_id) || null,
    source: text(row.source),
    createdAt: row.createdAt ?? row.created_at ?? null,
    updatedAt: row.updatedAt ?? row.updated_at ?? null,
  };
}

/** Complete-register compatibility reader; never searches contact or billing fields. */
export function listClientsFromWorkspace(workspace, query) {
  const source = workspace?.clients == null ? [] : workspace.clients;
  if (!Array.isArray(source)) throw new Error('Client compatibility register is invalid.');

  const ids = new Set();
  const codes = new Set();
  for (const client of source) {
    const id = idOf(client);
    const companyName = text(client?.company ?? client?.companyName ?? client?.name);
    const status = text(client?.status);
    if (!client || typeof client !== 'object' || Array.isArray(client) || !id || ids.has(id)
      || !companyName || !ALLOWED_STATUSES.has(status)) {
      throw new Error('Client compatibility register contains an invalid or duplicate record; reconcile it before paging.');
    }
    ids.add(id);
    const code = normalized(client?.recordCode ?? client?.clientCode);
    if (code && codes.has(code)) throw new Error('Client compatibility register contains duplicate client codes; reconcile it before paging.');
    if (code) codes.add(code);
  }

  const needle = normalized(query?.query);
  const filtered = source.filter((client) => {
    if (query?.status && normalized(client?.status) !== normalized(query.status)) return false;
    if (query?.leadStage && normalized(client?.leadStage) !== normalized(query.leadStage)) return false;
    if (query?.ownerId && text(client?.ownerId) !== query.ownerId) return false;
    const followUp = text(client?.followUp);
    if (query?.followUpFrom && (!followUp || followUp < query.followUpFrom)) return false;
    if (query?.followUpTo && (!followUp || followUp > query.followUpTo)) return false;
    return !needle || clientSearchText(client).includes(needle);
  }).sort((left, right) => {
    const updated = text(right?.updatedAt).localeCompare(text(left?.updatedAt));
    return updated || idOf(left).localeCompare(idOf(right));
  });

  return {
    rows: filtered.slice(query.offset, query.offset + query.pageSize).map(clientListRow),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady: false,
    source: 'workspace_compatibility',
  };
}

/** Validates the service-role RPC response before the Worker projects any client fields. */
export function normalizeClientRegistryPage(result, query) {
  const rows = result?.rows;
  const total = Number(result?.total);
  const projectionReady = result?.projection_ready ?? result?.projectionReady;
  if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < 0
    || typeof projectionReady !== 'boolean' || rows.length > query.pageSize || total < rows.length) {
    throw new Error('RecruitOS client registry returned an invalid page.');
  }
  if (!projectionReady && (rows.length !== 0 || total !== 0)) {
    throw new Error('RecruitOS client registry returned an inconsistent compatibility marker.');
  }
  const normalizedRows = rows.map(clientListRow);
  const ids = new Set();
  for (const row of normalizedRows) {
    if (!row.id || !row.companyName || !ALLOWED_STATUSES.has(row.status) || ids.has(row.id)) {
      throw new Error('RecruitOS client registry returned an invalid or duplicate client.');
    }
    ids.add(row.id);
  }
  return {
    rows: normalizedRows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    projectionReady,
    source: projectionReady ? 'relational' : 'workspace_compatibility',
  };
}


const CLIENT_DETAIL_PUBLIC_KEYS = new Set([
  'id', 'clientCode', 'companyName', 'name', 'industry', 'companySize',
  'status', 'pipelineStage', 'ownerId', 'source', 'createdAt', 'updatedAt',
]);
const CLIENT_RECORD_ID_MAX_LENGTH = 120;

/** Validates one bounded client detail RPC result and rejects private or unexpected columns. */
export function normalizeClientRegistryRecord(result) {
  const rows = result?.rows;
  const total = result?.total;
  const projectionReady = result?.projection_ready ?? result?.projectionReady;
  if (!Array.isArray(rows) || !Number.isSafeInteger(total) || total < 0
    || typeof projectionReady !== 'boolean') {
    throw new Error('RecruitOS client detail registry returned an invalid response.');
  }
  if (!projectionReady) {
    if (rows.length !== 0 || total !== 0) {
      throw new Error('RecruitOS client detail registry returned an inconsistent compatibility marker.');
    }
    return { record: null, projectionReady: false, source: 'workspace_compatibility' };
  }
  if (rows.length > 1 || total !== rows.length) {
    throw new Error('RecruitOS client detail registry returned an inconsistent record count.');
  }
  if (rows.length === 0) return { record: null, projectionReady: true, source: 'relational' };

  const source = rows[0];
  if (!source || typeof source !== 'object' || Array.isArray(source)
    || Object.keys(source).some((key) => !CLIENT_DETAIL_PUBLIC_KEYS.has(key))) {
    throw new Error('RecruitOS client detail registry returned a field outside the public projection.');
  }
  for (const key of CLIENT_DETAIL_PUBLIC_KEYS) {
    if (source[key] != null && !['createdAt', 'updatedAt'].includes(key) && typeof source[key] !== 'string') {
      throw new Error('RecruitOS client detail registry returned an invalid field type.');
    }
  }
  const record = clientListRow(source);
  if (!record.id || record.id.length > CLIENT_RECORD_ID_MAX_LENGTH || !record.companyName
    || record.companyName.length > 200 || !ALLOWED_STATUSES.has(record.status)
    || record.clientCode.length > 120 || record.industry.length > 120
    || record.companySize.length > 40 || record.ownerId && record.ownerId.length > MAX_ID_LENGTH
    || (record.pipelineStage && !ALLOWED_LEAD_STAGES.has(record.pipelineStage))
    || record.source.length > 120) {
    throw new Error('RecruitOS client detail registry returned an invalid client record.');
  }
  for (const timestamp of [record.createdAt, record.updatedAt]) {
    if (timestamp !== null && (typeof timestamp !== 'string' || !Number.isFinite(Date.parse(timestamp)))) {
      throw new Error('RecruitOS client detail registry returned an invalid timestamp.');
    }
  }
  return { record, projectionReady: true, source: 'relational' };
}
