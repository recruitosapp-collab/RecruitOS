import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listAgreementsFromWorkspace,
  normalizeAgreementRegistryPage,
  parseAgreementListQuery,
} from './agreementRegistryQuery.js';

const row = (overrides = {}) => ({
  id: 'agreement-1', recordCode: 'AGR-001', clientId: 'client-1', client: 'Acme India',
  agreement: 'Acme MSA', type: 'MSA', status: 'Active', feeModel: 'Contingency percentage',
  feeRate: 8.33, fixedFee: 0, retainerAmount: 0, shortlistAmount: 0, completionAmount: 0,
  staffingRate: 0, staffingUnit: '', paymentTerms: 'Net 30', replacementDays: 90,
  noticePeriod: '30 days', startDate: '2026-01-01', endDate: '2027-01-01', value: 100000,
  currency: 'INR', currentVersion: 2, approvedAt: '2026-01-02T00:00:00.000Z',
  approvedById: 'owner-1', createdAt: '2025-12-20T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z', versionCount: 2, eventCount: 3, ...overrides,
});
const query = (overrides = {}) => ({
  query: '', status: null, type: null, clientId: null,
  effectiveFrom: null, effectiveTo: null, expiryFrom: null, expiryTo: null,
  page: 1, pageSize: 25, offset: 0, ...overrides,
});
const workspace = (rows) => ({ workspaceData: { Agreements: rows } });

test('parses default agreement pagination and bounded filters', () => {
  const parsed = parseAgreementListQuery(new URLSearchParams());
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.page, 1);
  assert.equal(parsed.value.pageSize, 25);
  assert.equal(parsed.value.offset, 0);
});

test('normalizes agreement status, type, client and date filters', () => {
  const parsed = parseAgreementListQuery(new URLSearchParams('status=active&type=msa&clientId=client-1&effectiveFrom=2026-01-01&expiryTo=2027-12-31&page=2&pageSize=10'));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.status, 'Active');
  assert.equal(parsed.value.type, 'MSA');
  assert.equal(parsed.value.clientId, 'client-1');
  assert.equal(parsed.value.offset, 10);
});

test('rejects unknown agreement status and type', () => {
  assert.equal(parseAgreementListQuery(new URLSearchParams('status=Signed')).ok, false);
  assert.equal(parseAgreementListQuery(new URLSearchParams('type=Unknown')).ok, false);
});

test('rejects invalid calendar dates and inverted date ranges', () => {
  assert.equal(parseAgreementListQuery(new URLSearchParams('effectiveFrom=2026-02-30')).ok, false);
  assert.equal(parseAgreementListQuery(new URLSearchParams('expiryFrom=2027-01-01&expiryTo=2026-01-01')).ok, false);
});

test('rejects excessive search, identifiers and pagination offsets', () => {
  assert.equal(parseAgreementListQuery(new URLSearchParams('q=' + 'x'.repeat(121))).ok, false);
  assert.equal(parseAgreementListQuery(new URLSearchParams('clientId=' + 'x'.repeat(129))).ok, false);
  assert.equal(parseAgreementListQuery(new URLSearchParams('page=10000&pageSize=51')).ok, false);
});

test('compatibility reader applies filters and stable ordering', () => {
  const older = row({ id: 'agreement-2', recordCode: 'AGR-002', updatedAt: '2025-01-01T00:00:00.000Z', status: 'Draft' });
  const newer = row({ id: 'agreement-1', updatedAt: '2026-01-02T00:00:00.000Z' });
  const result = listAgreementsFromWorkspace(workspace([older, newer]), query({ status: 'Active' }));
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, 'agreement-1');
  assert.equal(result.source, 'workspace_compatibility');
});

test('compatibility reader uses ID as deterministic tie breaker', () => {
  const rows = [
    row({ id: 'agreement-b', recordCode: 'AGR-B' }),
    row({ id: 'agreement-a', recordCode: 'AGR-A' }),
  ];
  const result = listAgreementsFromWorkspace(workspace(rows), query());
  assert.deepEqual(result.rows.map((item) => item.id), ['agreement-a', 'agreement-b']);
});

test('compatibility reader rejects missing and duplicate IDs', () => {
  assert.throws(() => listAgreementsFromWorkspace(workspace([row(), row()]), query()));
  assert.throws(() => listAgreementsFromWorkspace(workspace([{ ...row(), id: '' }]), query()));
});

test('compatibility reader rejects duplicate agreement codes case-insensitively', () => {
  assert.throws(() => listAgreementsFromWorkspace(workspace([row(), row({ id: 'agreement-2', recordCode: 'agr-001' })]), query()));
});

test('normalizes a relational agreement page', () => {
  const result = normalizeAgreementRegistryPage({
    rows: [row()], total: 1, projection_ready: true,
  }, query());
  assert.equal(result.projectionReady, true);
  assert.equal(result.source, 'relational');
  assert.equal(result.rows[0].currentVersion, 2);
  assert.equal(result.rows[0].versionCount, 2);
});

test('accepts only an empty incomplete-projection marker', () => {
  const result = normalizeAgreementRegistryPage({ rows: [], total: 0, projection_ready: false }, query());
  assert.equal(result.projectionReady, false);
  assert.equal(result.source, 'workspace_compatibility');
  assert.throws(() => normalizeAgreementRegistryPage({ rows: [row()], total: 1, projection_ready: false }, query()));
});

test('rejects duplicate relational IDs and invalid financial values', () => {
  assert.throws(() => normalizeAgreementRegistryPage({ rows: [row(), row()], total: 2, projection_ready: true }, query()));
  assert.throws(() => normalizeAgreementRegistryPage({ rows: [row({ fixedFee: -1 })], total: 1, projection_ready: true }, query()));
});

test('compatibility reader rejects unlinked or malformed commercial records', () => {
  assert.throws(() => listAgreementsFromWorkspace(workspace([row({ clientId: '' })]), query()));
  assert.throws(() => listAgreementsFromWorkspace(workspace([row({ type: 'Unknown' })]), query()));
});
