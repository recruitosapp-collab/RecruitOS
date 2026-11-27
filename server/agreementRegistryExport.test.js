import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { exportAgreementsFromWorkspace, normalizeAgreementRegistryExport, parseAgreementExportQuery } from './agreementRegistryQuery.js';
import { agreementRegistryCsvFilename, buildAgreementRegistryCsv } from './agreementRegistryExport.js';

const row = (overrides = {}) => ({
  id: 'agreement-1', recordCode: 'AGR-001', clientId: 'client-1', client: 'Acme, India',
  agreement: 'Acme "Master" Agreement', type: 'MSA', status: 'Active', feeModel: 'Contingency percentage',
  feeRate: 8.33, fixedFee: 0, retainerAmount: 0, shortlistAmount: 0, completionAmount: 0,
  staffingRate: 0, staffingUnit: '', paymentTerms: 'Net 30', replacementDays: 90,
  noticePeriod: '30 days', startDate: '2026-01-01', endDate: '2027-01-01', value: 100000,
  currency: 'INR', currentVersion: 2, approvedAt: '2026-01-02T00:00:00.000Z',
  createdAt: '2025-12-20T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
  versionCount: 2, eventCount: 3, latestEventAt: '2026-01-02T00:00:00.000Z',
  clientAddress: 'PRIVATE-ADDRESS', gstin: 'PRIVATE-GSTIN', documentAssetId: 'PRIVATE-DOCUMENT',
  ...overrides,
});
const workspace = (rows) => ({ workspaceData: { Agreements: rows } });

test('parses bounded agreement export filters and fixes the export cap', () => {
  const parsed = parseAgreementExportQuery(new URLSearchParams('q=Acme&status=active&type=msa&clientId=client-1&effectiveFrom=2026-01-01'));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.status, 'Active');
  assert.equal(parsed.value.type, 'MSA');
  assert.equal(parsed.value.maxRows, 5000);
  assert.equal(parsed.value.offset, 0);
});

test('rejects page controls on a full-register export', () => {
  assert.equal(parseAgreementExportQuery(new URLSearchParams('page=2')).ok, false);
  assert.equal(parseAgreementExportQuery(new URLSearchParams('pageSize=50')).ok, false);
});

test('normalizes complete relational export and rejects partial projections', () => {
  const result = normalizeAgreementRegistryExport({ rows: [row()], total: 1, projection_ready: true, too_many: false }, 5000);
  assert.equal(result.projectionReady, true);
  assert.equal(result.tooMany, false);
  assert.equal(result.rows[0].id, 'agreement-1');
  assert.equal(normalizeAgreementRegistryExport({ rows: [], total: 0, projection_ready: false, too_many: false }).projectionReady, false);
  assert.throws(() => normalizeAgreementRegistryExport({ rows: [row()], total: 1, projection_ready: false, too_many: false }));
});

test('accepts only an explicit over-limit marker with no partial rows', () => {
  const result = normalizeAgreementRegistryExport({ rows: [], total: 5001, projection_ready: true, too_many: true }, 5000);
  assert.equal(result.tooMany, true);
  assert.equal(result.total, 5001);
  assert.throws(() => normalizeAgreementRegistryExport({ rows: [row()], total: 5001, projection_ready: true, too_many: true }, 5000));
  assert.throws(() => normalizeAgreementRegistryExport({ rows: [row()], total: 5001, projection_ready: true, too_many: false }, 5000));
});

test('compatibility export returns all filtered rows or rejects the whole export', () => {
  const result = exportAgreementsFromWorkspace(workspace([row(), row({ id: 'agreement-2', recordCode: 'AGR-002', status: 'Draft' })]), { maxRows: 5000, query: '', status: null, type: null, clientId: null, offset: 0 });
  assert.equal(result.total, 2);
  assert.equal(result.rows.length, 2);
  const tooMany = exportAgreementsFromWorkspace(workspace(Array.from({ length: 5001 }, (_, index) => row({ id: 'agreement-' + index, recordCode: 'AGR-' + index }))), { maxRows: 5000 });
  assert.equal(tooMany.tooMany, true);
  assert.deepEqual(tooMany.rows, []);
});

test('compatibility export refuses a missing workspace or missing Agreements array', () => {
  assert.throws(() => exportAgreementsFromWorkspace(null, { maxRows: 5000 }));
  assert.throws(() => exportAgreementsFromWorkspace({ workspaceData: {} }, { maxRows: 5000 }));
});

test('CSV escapes delimiters and neutralizes spreadsheet formulas without private fields', () => {
  const csv = buildAgreementRegistryCsv([row({ agreement: '=HYPERLINK("https://example.test","open")', client: 'Acme, India' })]);
  assert.ok(csv.startsWith('\uFEFF"Agreement ID"'));
  assert.ok(csv.includes('"\'=HYPERLINK(""https://example.test"",""open"")"'));
  assert.ok(csv.includes('"Acme, India"'));
  assert.equal(csv.includes('PRIVATE-ADDRESS'), false);
  assert.equal(csv.includes('PRIVATE-GSTIN'), false);
  assert.equal(csv.includes('PRIVATE-DOCUMENT'), false);
});

test('CSV export rejects malformed rows and record counts above the hard cap', () => {
  assert.throws(() => buildAgreementRegistryCsv([{}]));
  assert.throws(() => buildAgreementRegistryCsv(Array.from({ length: 5001 }, () => row())));
});

test('export filename is deterministic and contains no user-controlled path', () => {
  assert.equal(agreementRegistryCsvFilename(new Date('2026-11-28T02:00:00.000Z')), 'RecruitOS-agreements-2026-11-28.csv');
});

test('export migration is bounded, tenant locked, fixed-path and service-role only', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261128022300_recruitos_agreement_registry_export.sql', import.meta.url), 'utf8');
  assert.match(migration, /p_max_rows\s*>\s*5000/);
  assert.match(migration, /perform 1 from public\.agencies[\s\S]*for share/i);
  assert.match(migration, /public\.workspace_stores[\s\S]*for share/i);
  assert.match(migration, /public\.recruitos_list_agreement_registry/);
  assert.match(migration, /search_path\s*=\s*pg_catalog,\s*pg_temp/i);
  assert.match(migration, /auth\.role\(\)\s*<>\s*'service_role'/);
  assert.match(migration, /grant execute[\s\S]*to service_role/i);
  assert.match(migration, /revoke all[\s\S]*from public,\s*anon,\s*authenticated/i);
  assert.match(migration, /v_offset\s*<\s*v_total/);
  assert.match(migration, /jsonb_array_length\(v_rows\)\s*<>\s*v_total/);
});

test('export postflight is read-only and checks exact grants and search path', async () => {
  const sql = await readFile(new URL('../supabase/verification/agreement_registry_export_postflight.sql', import.meta.url), 'utf8');
  assert.match(sql, /^\s*--.*\nwith[\s\S]*select/i);
  assert.match(sql, /has_function_privilege\('service_role'/i);
  assert.match(sql, /has_function_privilege\('anon'/i);
  assert.match(sql, /has_function_privilege\('authenticated'/i);
  assert.doesNotMatch(sql, /\b(insert|update|delete|alter|create|drop|grant|revoke)\b/i);
});

test('Node compatibility route uses the same tenant-scoped export RPC and audit event', async () => {
  const source = await readFile(new URL('./index.js', import.meta.url), 'utf8');
  assert.match(source, /readCloudAgreementRegistryExport/);
  assert.match(source, /parseAgreementExportQuery/);
  assert.match(source, /persistAuditEvents\(\[auditEvent\(actor,\s*'exported',\s*'Agreement Registry'/);
  assert.match(source, /text\/csv/);
});
