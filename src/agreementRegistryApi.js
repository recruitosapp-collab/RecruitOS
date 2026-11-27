const PAGE_SIZE_DEFAULT = 25;
const MAX_PAGE_SIZE = 50;
const MAX_QUERY_LENGTH = 120;
const text = (value) => String(value ?? '').trim();

function normalizedFilters({ query = '', status = 'All', type = 'All' } = {}) {
  const search = text(query);
  const normalizedStatus = text(status);
  const normalizedType = text(type);
  if (search.length > MAX_QUERY_LENGTH) throw new Error('Agreement search text cannot exceed 120 characters.');
  if (normalizedStatus.length > 64 || normalizedType.length > 64) throw new Error('Agreement filter is invalid.');
  return { search, status: normalizedStatus, type: normalizedType };
}

export function buildAgreementRegistryRequest({ query = '', status = 'All', type = 'All', page = 1, pageSize = PAGE_SIZE_DEFAULT } = {}) {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Agreement page must be a positive whole number.');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) throw new Error('Agreement page size is outside the allowed range.');
  const value = normalizedFilters({ query, status, type });
  const params = new URLSearchParams({ view: 'agreements', page: String(page), pageSize: String(pageSize) });
  if (value.search) params.set('q', value.search);
  if (value.status && value.status !== 'All') params.set('status', value.status);
  if (value.type && value.type !== 'All') params.set('type', value.type);
  return { url: '/api/workspace?' + params.toString(), init: { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } } };
}

export function buildAgreementRegistryExportRequest({ query = '', status = 'All', type = 'All' } = {}) {
  const value = normalizedFilters({ query, status, type });
  const params = new URLSearchParams({ view: 'agreements', export: 'csv' });
  if (value.search) params.set('q', value.search);
  if (value.status && value.status !== 'All') params.set('status', value.status);
  if (value.type && value.type !== 'All') params.set('type', value.type);
  return { url: '/api/workspace?' + params.toString(), init: { method: 'GET', credentials: 'same-origin', headers: { Accept: 'text/csv' } } };
}

export function normalizeAgreementRegistryApiPage(payload, expected) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Array.isArray(payload.rows)
    || !Number.isSafeInteger(payload.total) || payload.total < 0 || payload.page !== expected.page
    || payload.pageSize !== expected.pageSize || typeof payload.projectionReady !== 'boolean'
    || typeof payload.source !== 'string' || !payload.source) throw new Error('Agreement registry returned an invalid page.');
  const offset = (expected.page - 1) * expected.pageSize;
  if (payload.rows.length > expected.pageSize || (payload.rows.length === 0 && offset < payload.total)
    || (payload.rows.length > 0 && payload.total < offset + payload.rows.length)) throw new Error('Agreement registry returned inconsistent pagination metadata.');
  const ids = new Set();
  for (const row of payload.rows) {
    const id = text(row?.id);
    if (!row || typeof row !== 'object' || Array.isArray(row) || !id || ids.has(id)) throw new Error('Agreement registry returned a missing or duplicate record ID.');
    ids.add(id);
  }
  return { ...payload, rows: payload.rows };
}

async function responseError(response, fallback) {
  let payload = null;
  try { payload = await response.json(); } catch { /* ignore non-JSON error bodies */ }
  const error = new Error(text(payload?.error) || fallback);
  error.status = response.status;
  error.code = text(payload?.code) || 'AGREEMENT_REGISTRY_UNAVAILABLE';
  return error;
}

export async function fetchAgreementRegistryPage(options, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Agreement registry fetch is unavailable.');
  const request = buildAgreementRegistryRequest(options);
  let response;
  try { response = await fetchImpl(request.url, { ...request.init, signal: options.signal }); }
  catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error('Agreement registry could not be reached. Try again.');
  }
  if (!response.ok) throw await responseError(response, 'Agreement registry could not be loaded.');
  let payload;
  try { payload = await response.json(); } catch { throw new Error('Agreement registry returned an invalid response.'); }
  return normalizeAgreementRegistryApiPage(payload, options);
}

export async function fetchAgreementRegistryCsv(options, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Agreement export fetch is unavailable.');
  const request = buildAgreementRegistryExportRequest(options);
  let response;
  try { response = await fetchImpl(request.url, { ...request.init, signal: options.signal }); }
  catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error('Agreement export could not be reached. Try again.');
  }
  if (!response.ok) throw await responseError(response, 'Agreement CSV export could not be generated.');
  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
  if (!contentType.includes('text/csv')) throw new Error('Agreement export returned an unexpected file type.');
  const blob = await response.blob();
  if (!blob || !Number.isFinite(blob.size) || blob.size < 4) throw new Error('Agreement export returned an empty file.');
  const disposition = String(response.headers?.get?.('content-disposition') || '');
  const match = disposition.match(/filename="(RecruitOS-agreements-\d{4}-\d{2}-\d{2}\.csv)"/);
  return { blob, filename: match?.[1] || 'RecruitOS-agreements.csv' };
}
