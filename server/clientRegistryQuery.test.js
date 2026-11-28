import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listClientsFromWorkspace,
  normalizeClientRegistryPage,
  normalizeClientRegistryRecord,
  parseClientListQuery,
} from './clientRegistryQuery.js';

const legacyClient = {
  id: 'client-1', recordCode: 'CLI-001', company: 'Acme India',
  industry: 'Technology', companySize: '51-200', status: 'Lead',
  leadStage: 'Contacted', ownerId: 'owner-1', source: 'Referral',
  followUp: '2026-11-30', email: 'private@example.test', phone: '+911234567890',
  gstin: 'PRIVATE-GSTIN', billingAddress: 'Private address', notes: 'Private notes',
  updatedAt: '2026-11-28T10:00:00.000Z',
};

test('client list parser validates CRM filters and bounded pagination', () => {
  const parsed = parseClientListQuery(new URLSearchParams(
    'q=Acme&status=Lead&leadStage=Contacted&ownerId=owner-1&followUpFrom=2026-11-01&followUpTo=2026-11-30&page=2&pageSize=10',
  ));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    query: 'Acme', status: 'Lead', leadStage: 'Contacted', ownerId: 'owner-1',
    followUpFrom: '2026-11-01', followUpTo: '2026-11-30',
    page: 2, pageSize: 10, offset: 10,
  });
});

test('client list parser rejects invalid status, lead stage and calendar ranges', () => {
  for (const query of [
    'status=Deleted',
    'leadStage=Unknown',
    'followUpFrom=2026-02-30',
    'followUpFrom=2026-12-01&followUpTo=2026-11-01',
    'page=10001&pageSize=50',
  ]) {
    assert.equal(parseClientListQuery(new URLSearchParams(query)).ok, false, query);
  }
});

test('compatibility search does not inspect client contact, tax, billing or note fields', () => {
  const query = parseClientListQuery(new URLSearchParams('q=private%40example.test')).value;
  const page = listClientsFromWorkspace({ clients: [legacyClient] }, query);
  assert.equal(page.total, 0);
  assert.equal(page.rows.length, 0);
  const safe = listClientsFromWorkspace({ clients: [legacyClient] }, parseClientListQuery(new URLSearchParams('q=acme')).value);
  assert.equal(safe.total, 1);
  assert.equal(safe.rows[0].companyName, 'Acme India');
  assert.equal(safe.rows[0].email, undefined);
  assert.equal(safe.rows[0].phone, undefined);
  assert.equal(safe.rows[0].gstin, undefined);
  assert.equal(safe.rows[0].billingAddress, undefined);
  assert.equal(safe.rows[0].notes, undefined);
});

test('compatibility list rejects duplicate IDs, duplicate client codes and invalid records', () => {
  const query = parseClientListQuery(new URLSearchParams()).value;
  assert.throws(() => listClientsFromWorkspace({ clients: [legacyClient, legacyClient] }, query), /invalid or duplicate/);
  assert.throws(() => listClientsFromWorkspace({ clients: [legacyClient, { ...legacyClient, id: 'client-2' }] }, query), /duplicate client codes/);
  assert.throws(() => listClientsFromWorkspace({ clients: [{ ...legacyClient, status: 'Unknown' }] }, query), /invalid or duplicate/);
});

test('compatibility list filters by status, stage, owner and follow-up date', () => {
  const query = parseClientListQuery(new URLSearchParams(
    'status=Lead&leadStage=Contacted&ownerId=owner-1&followUpFrom=2026-11-01&followUpTo=2026-11-30',
  )).value;
  const page = listClientsFromWorkspace({ clients: [legacyClient, { ...legacyClient, id: 'client-2', recordCode: 'CLI-002', status: 'Active' }] }, query);
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].id, 'client-1');
});

test('RPC page normalization accepts only bounded, unique, complete client rows', () => {
  const query = parseClientListQuery(new URLSearchParams('page=2&pageSize=10')).value;
  const page = normalizeClientRegistryPage({
    rows: [{ id: 'client-1', clientCode: 'CLI-001', companyName: 'Acme India', status: 'Active' }],
    total: 11, projection_ready: true,
  }, query);
  assert.equal(page.projectionReady, true);
  assert.equal(page.source, 'relational');
  assert.equal(page.page, 2);
  assert.equal(page.pageSize, 10);
  assert.throws(() => normalizeClientRegistryPage({
    rows: [{ id: 'client-1', companyName: 'Acme', status: 'Active' }],
    total: 1, projection_ready: false,
  }, query), /inconsistent compatibility marker/);
  assert.throws(() => normalizeClientRegistryPage({
    rows: [{ id: 'client-1', companyName: 'Acme', status: 'Active' }, { id: 'client-1', companyName: 'Acme', status: 'Active' }],
    total: 2, projection_ready: true,
  }, query), /invalid or duplicate/);
});

test('RPC page normalization rejects missing metadata and over-sized pages', () => {
  const query = parseClientListQuery(new URLSearchParams()).value;
  assert.throws(() => normalizeClientRegistryPage({ rows: [], total: 0 }, query), /invalid page/);
  assert.throws(() => normalizeClientRegistryPage({
    rows: Array.from({ length: 51 }, (_, index) => ({ id: 'client-' + index, companyName: 'Acme', status: 'Active' })),
    total: 51, projection_ready: true,
  }, query), /invalid page/);
});


test('client detail normalizer accepts only one safe tenant registry record', () => {
  const result = normalizeClientRegistryRecord({
    rows: [{
      id: 'client-1', clientCode: 'CLI-001', companyName: 'Acme India', name: 'Acme India',
      industry: 'Technology', companySize: '51-200', status: 'Active',
      pipelineStage: 'Qualified', ownerId: 'owner-1', source: 'Referral',
      createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
    }],
    total: 1, projection_ready: true,
  });
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.companyName, 'Acme India');
  assert.equal(result.record.email, undefined);
  assert.equal(result.record.gstin, undefined);
});

test('client detail normalizer accepts only an empty incomplete marker or zero/one matching row', () => {
  const marker = normalizeClientRegistryRecord({ rows: [], total: 0, projection_ready: false });
  assert.equal(marker.projectionReady, false);
  assert.equal(marker.record, null);
  const missing = normalizeClientRegistryRecord({ rows: [], total: 0, projection_ready: true });
  assert.equal(missing.projectionReady, true);
  assert.equal(missing.record, null);
  assert.throws(() => normalizeClientRegistryRecord({
    rows: [{ id: 'client-1', companyName: 'Acme', status: 'Active' }],
    total: 0, projection_ready: true,
  }), /inconsistent record count/);
});

test('client detail normalizer rejects PII, unknown fields, duplicate rows and invalid status', () => {
  assert.throws(() => normalizeClientRegistryRecord({
    rows: [{ id: 'client-1', companyName: 'Acme', status: 'Active', email: 'private@example.test' }],
    total: 1, projection_ready: true,
  }), /outside the public projection/);
  assert.throws(() => normalizeClientRegistryRecord({
    rows: [
      { id: 'client-1', companyName: 'Acme', status: 'Active' },
      { id: 'client-2', companyName: 'Other', status: 'Active' },
    ],
    total: 2, projection_ready: true,
  }), /inconsistent record count/);
  assert.throws(() => normalizeClientRegistryRecord({
    rows: [{ id: 'client-1', companyName: 'Acme', status: 'Deleted' }],
    total: 1, projection_ready: true,
  }), /invalid client record/);
  assert.throws(() => normalizeClientRegistryRecord({
    rows: [{ id: 'client-1', companyName: 'Acme', status: 'Active', updatedAt: 'not-a-date' }],
    total: 1, projection_ready: true,
  }), /invalid timestamp/);
});
