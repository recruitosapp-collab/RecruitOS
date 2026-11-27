import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  buildAgreementRegistryExportRequest, buildAgreementRegistryRequest, fetchAgreementRegistryCsv,
  fetchAgreementRegistryPage, normalizeAgreementRegistryApiPage,
} from './agreementRegistryApi.js';

const row = { id: 'agreement-1', agreement: 'Acme MSA', type: 'MSA', status: 'Active' };
const page = (overrides = {}) => ({ rows: [row], total: 1, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility', ...overrides });

test('builds a tenant-closed page request with stable filters and same-origin credentials', () => {
  const request = buildAgreementRegistryRequest({ query: ' Acme ', status: 'Active', type: 'MSA', page: 2, pageSize: 25 });
  const url = new URL(request.url, 'https://recruitos.test');
  assert.equal(url.pathname, '/api/workspace');
  assert.equal(url.searchParams.get('view'), 'agreements');
  assert.equal(url.searchParams.get('q'), 'Acme');
  assert.equal(url.searchParams.get('status'), 'Active');
  assert.equal(url.searchParams.get('type'), 'MSA');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.has('tenantId'), false);
  assert.equal(request.init.credentials, 'same-origin');
});

test('rejects invalid pagination and excessive search/filter values', () => {
  assert.throws(() => buildAgreementRegistryRequest({ page: 0 }));
  assert.throws(() => buildAgreementRegistryRequest({ pageSize: 51 }));
  assert.throws(() => buildAgreementRegistryRequest({ query: 'x'.repeat(121) }));
  assert.throws(() => buildAgreementRegistryRequest({ type: 'x'.repeat(65) }));
});

test('normalizes complete pages and rejects duplicate IDs or inconsistent totals', () => {
  assert.equal(normalizeAgreementRegistryApiPage(page(), { page: 1, pageSize: 25 }).rows[0].id, 'agreement-1');
  assert.equal(normalizeAgreementRegistryApiPage(page({ projectionReady: true, source: 'relational' }), { page: 1, pageSize: 25 }).projectionReady, true);
  assert.throws(() => normalizeAgreementRegistryApiPage(page({ rows: [row, row] }), { page: 1, pageSize: 25 }));
  assert.throws(() => normalizeAgreementRegistryApiPage(page({ total: 30, rows: [] }), { page: 1, pageSize: 25 }));
});

test('fetches an authenticated page and rejects safe API errors without snapshot fallback', async () => {
  let captured;
  const result = await fetchAgreementRegistryPage({ query: 'Acme', page: 1, pageSize: 25 }, async (url, init) => {
    captured = { url, init }; return { ok: true, async json() { return page(); } };
  });
  assert.equal(captured.init.credentials, 'same-origin');
  assert.equal(new URL(captured.url, 'https://recruitos.test').searchParams.get('q'), 'Acme');
  assert.equal(result.rows[0].id, 'agreement-1');
  await assert.rejects(fetchAgreementRegistryPage({ page: 1, pageSize: 25 }, async () => ({
    ok: false, status: 503, async json() { return { error: 'Agreement registry unavailable.', code: 'AGREEMENT_REGISTRY_READ_UNAVAILABLE' }; },
  })), (error) => error.status === 503 && error.code === 'AGREEMENT_REGISTRY_READ_UNAVAILABLE');
});

test('builds a full-register CSV request without page or tenant selectors', () => {
  const request = buildAgreementRegistryExportRequest({ query: 'Acme', status: 'Active', type: 'MSA' });
  const url = new URL(request.url, 'https://recruitos.test');
  assert.equal(url.searchParams.get('view'), 'agreements');
  assert.equal(url.searchParams.get('export'), 'csv');
  assert.equal(url.searchParams.has('page'), false);
  assert.equal(url.searchParams.has('pageSize'), false);
  assert.equal(url.searchParams.has('tenantId'), false);
  assert.equal(request.init.headers.Accept, 'text/csv');
});

test('downloads only CSV responses and accepts the fixed server filename', async () => {
  const blob = new Blob(['\uFEFF"Agreement ID"\r\n"agreement-1"\r\n'], { type: 'text/csv' });
  const result = await fetchAgreementRegistryCsv({ query: 'Acme' }, async () => ({
    ok: true,
    headers: { get(name) { return name === 'content-type' ? 'text/csv; charset=utf-8' : 'attachment; filename="RecruitOS-agreements-2026-11-28.csv"'; } },
    async blob() { return blob; },
  }));
  assert.equal(result.filename, 'RecruitOS-agreements-2026-11-28.csv');
  assert.equal(result.blob.size, blob.size);
});

test('rejects non-CSV, empty and over-limit export responses', async () => {
  await assert.rejects(fetchAgreementRegistryCsv({}, async () => ({ ok: true, headers: { get() { return 'application/json'; } }, async blob() { return new Blob(['{}']); } })));
  await assert.rejects(fetchAgreementRegistryCsv({}, async () => ({ ok: true, headers: { get(name) { return name === 'content-type' ? 'text/csv' : ''; } }, async blob() { return new Blob([]); } })));
  await assert.rejects(fetchAgreementRegistryCsv({}, async () => ({ ok: false, status: 413, async json() { return { error: 'Export exceeds 5000 records.', code: 'AGREEMENT_EXPORT_LIMIT_EXCEEDED' }; } })), (error) => error.status === 413 && error.code === 'AGREEMENT_EXPORT_LIMIT_EXCEEDED');
});

test('Agreements UI uses the gated server page and server-side CSV export actions', async () => {
  const source = await readFile(new URL('./WorkspaceModules.jsx', import.meta.url), 'utf8');
  assert.match(source, /VITE_AGREEMENT_REGISTRY_SERVER_PAGINATION/);
  assert.match(source, /fetchAgreementRegistryPage/);
  assert.match(source, /fetchAgreementRegistryCsv/);
  assert.match(source, /agreementPageData\.rows/);
  assert.match(source, /Download CSV/);
  assert.match(source, /agreementExportError/);
  assert.match(source, /agreementHistoryVersions/);
  assert.match(source, /item\.versionCount/);
  assert.match(source, /permissions\?\.modules\?\.includes\('Agreements'\)/);
});
