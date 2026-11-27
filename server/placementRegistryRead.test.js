import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listPlacementsFromWorkspace, normalizePlacementRegistryPage, parsePlacementListQuery } from './placementRegistryQuery.js';

const placement = (id, overrides = {}) => ({
  id, recordCode: 'PLC-' + id, candidateId: 'candidate-' + id, candidate: 'Candidate ' + id,
  clientId: 'client-1', client: 'Client One', requirementId: 'job-1', role: 'Engineer',
  recruiterId: 'recruiter-1', recruiter: 'Recruiter One', vendorId: 'vendor-1', vendor: 'Vendor One',
  status: 'Joined', offerDate: '2026-01-01', joiningDate: '2026-01-10', currency: 'INR',
  guaranteeDays: 90, guaranteeUntil: '2026-04-10', replacementCaseStatus: 'Not applicable',
  offerChecklist: [], offerChecklistHistory: [], replacementCaseHistory: [], ...overrides,
});
const params = (values = {}) => new URLSearchParams(values);

test('placement query parser normalizes filters and stable page bounds', () => {
  const parsed = parsePlacementListQuery(params({
    q: ' Candidate ', status: 'joined', caseStatus: 'not applicable',
    candidateId: 'candidate-1', clientId: 'client-1', requirementId: 'job-1',
    recruiterId: 'recruiter-1', vendorId: 'vendor-1',
    dateFrom: '2026-01-01', dateTo: '2026-12-31', page: '2', pageSize: '10',
  }));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    query: 'Candidate', status: 'Joined', caseStatus: 'Not applicable',
    candidateId: 'candidate-1', clientId: 'client-1', requirementId: 'job-1',
    recruiterId: 'recruiter-1', vendorId: 'vendor-1',
    dateFrom: '2026-01-01', dateTo: '2026-12-31', page: 2, pageSize: 10, offset: 10,
  });
});

test('placement query parser rejects invalid enum, date, ID and oversized pagination', () => {
  assert.equal(parsePlacementListQuery(params({ status: 'Unknown' })).ok, false);
  assert.equal(parsePlacementListQuery(params({ caseStatus: 'Open' })).ok, false);
  assert.equal(parsePlacementListQuery(params({ dateFrom: '2026-02-30' })).ok, false);
  assert.equal(parsePlacementListQuery(params({ dateFrom: '2026-12-31', dateTo: '2026-01-01' })).ok, false);
  assert.equal(parsePlacementListQuery(params({ candidateId: 'x'.repeat(129) })).ok, false);
  assert.equal(parsePlacementListQuery(params({ page: '10000', pageSize: '51' })).ok, false);
});

test('workspace compatibility page filters by placement, recruiter, vendor and replacement case', () => {
  const rows = [
    placement('1', { status: 'Joined', replacementCaseStatus: 'Reported', recruiterId: 'recruiter-1' }),
    placement('2', { status: 'Offer Extended', replacementCaseStatus: 'Not applicable', recruiterId: 'recruiter-2', joiningDate: null }),
    placement('3', { status: 'Joined', replacementCaseStatus: 'Resolved', vendorId: 'vendor-2' }),
  ];
  const parsed = parsePlacementListQuery(params({ status: 'Joined', caseStatus: 'Reported', recruiterId: 'recruiter-1' }));
  const result = listPlacementsFromWorkspace({ workspaceData: { Placements: rows } }, parsed.value);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, '1');
  assert.equal(result.projectionReady, false);
});

test('workspace compatibility page uses stable date, update and ID ordering', () => {
  const rows = [
    placement('b', { joiningDate: '2026-02-01', updatedAt: '2026-02-02T00:00:00Z' }),
    placement('c', { joiningDate: '2026-02-01', updatedAt: '2026-02-03T00:00:00Z' }),
    placement('a', { joiningDate: '2026-02-01', updatedAt: '2026-02-03T00:00:00Z' }),
  ];
  const parsed = parsePlacementListQuery(params({ pageSize: '2' }));
  const result = listPlacementsFromWorkspace({ workspaceData: { Placements: rows } }, parsed.value);
  assert.deepEqual(result.rows.map((row) => row.id), ['a', 'c']);
});

test('workspace compatibility page rejects duplicate or missing placement IDs', () => {
  const parsed = parsePlacementListQuery(params({}));
  assert.throws(() => listPlacementsFromWorkspace({ workspaceData: { Placements: [placement('1'), placement('1')] } }, parsed.value), /duplicate ID/);
  assert.throws(() => listPlacementsFromWorkspace({ workspaceData: { Placements: [{ ...placement('1'), id: '' }] } }, parsed.value), /missing or duplicate ID/);
});

test('relational page requires a complete, bounded and unique projection', () => {
  const parsed = parsePlacementListQuery(params({ pageSize: '2' }));
  const row = placement('1');
  const page = normalizePlacementRegistryPage({ projection_ready: true, total: 1, rows: [row] }, parsed.value);
  assert.equal(page.source, 'relational');
  assert.equal(page.rows[0].id, '1');
  assert.throws(() => normalizePlacementRegistryPage({ projection_ready: true, total: 2, rows: [row, row, row] }, parsed.value), /page size/);
  assert.throws(() => normalizePlacementRegistryPage({ projection_ready: true, total: 2, rows: [row, row] }, parsed.value), /duplicate placement/);
  assert.throws(() => normalizePlacementRegistryPage({ projection_ready: false, total: 1, rows: [row] }, parsed.value), /compatibility marker/);
});

test('Worker and Node placement adapters use the same tenant-scoped RPC contract', () => {
  const workerStore = readFileSync(new URL('../worker-api/tenantStore.js', import.meta.url), 'utf8');
  const nodeStore = readFileSync(new URL('./cloudStore.js', import.meta.url), 'utf8');
  const workerRoute = readFileSync(new URL('../worker-api/workspaceRoutes.js', import.meta.url), 'utf8');
  const nodeRoute = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
  for (const source of [workerStore, nodeStore]) {
    assert.match(source, /recruitos_list_placement_registry/);
    assert.match(source, /p_tenant_id:\s*(tenant|tenantId)/);
    assert.match(source, /normalizePlacementRegistryPage/);
  }
  assert.match(workerRoute, /listPlacementRegistry/);
  assert.match(nodeRoute, /readCloudPlacementRegistry/);
  assert.match(nodeStore, /configuredTenantId = process\.env\.RECRUITOS_TENANT_ID\?\.trim\(\)/);
  assert.match(nodeStore, /requires an explicit tenant binding/);
});
