import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAgreementRegistryRecord } from './agreementRegistryDetailQuery.js';

const eventId = '00000000-0000-4000-8000-000000000001';
const terms = {
  agreement: 'Master Services Agreement',
  type: 'MSA',
  fee_model: 'Contingency percentage',
  fee_rate: 8.33,
  fixed_fee: 0,
  retainer_amount: 0,
  shortlist_amount: 0,
  completion_amount: 0,
  staffing_rate: 0,
  staffing_unit: '',
  payment_terms: '60 days',
  replacement_days: 90,
  notice_period: '',
  start_date: '2026-01-01',
  end_date: '2026-12-31',
  annual_value: 0,
  currency: 'INR',
  status: 'Active',
};
const record = {
  id: 'agreement-1',
  agreement_code: 'AGR-001',
  client_id: 'client-1',
  client_name: 'Acme India',
  agreement_name: 'Master Services Agreement',
  agreement_type: 'MSA',
  status: 'Active',
  currency: 'INR',
  fee_model: 'Contingency percentage',
  fee_rate_basis_points: 833,
  fixed_fee_minor: 0,
  retainer_amount_minor: 0,
  shortlist_amount_minor: 0,
  completion_amount_minor: 0,
  staffing_rate_minor: 0,
  staffing_unit: '',
  payment_terms: '60 days',
  replacement_days: 90,
  notice_period: '',
  effective_date: '2026-01-01',
  expiry_date: '2026-12-31',
  annual_value_minor: 0,
  current_version: 1,
  approved_at: '2026-01-01T10:00:00Z',
  created_at: '2025-12-20T10:00:00Z',
  updated_at: '2026-01-01T10:00:00Z',
  version_count: 1,
  event_count: 1,
  latest_event_at: '2026-01-01T10:00:00Z',
  versions: [{ version_no: 1, status: 'Active', created_at: '2026-01-01T10:00:00Z', terms }],
  history: [{ event_id: eventId, status: 'Active', occurred_at: '2026-01-01T10:00:00Z' }],
};

test('normalizes agreement detail, commercial terms and bounded version/event history', () => {
  const result = normalizeAgreementRegistryRecord({ projection_ready: true, record });
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.agreementCode, 'AGR-001');
  assert.equal(result.record.clientName, 'Acme India');
  assert.equal(result.record.feePercent, 8.33);
  assert.equal(result.record.replacementDays, 90);
  assert.equal(result.record.versions[0].terms.paymentTerms, '60 days');
  assert.equal(result.record.history[0].eventId, eventId);
});

test('accepts optional client/payment metadata without inventing values', () => {
  const result = normalizeAgreementRegistryRecord({
    projection_ready: true,
    record: { ...record, client_name: '', payment_terms: '', notice_period: '' },
  });
  assert.equal(result.record.clientName, '');
  assert.equal(result.record.paymentTerms, '');
  assert.equal(result.record.noticePeriod, '');
});

test('accepts only an empty explicit incomplete-projection marker', () => {
  assert.deepEqual(normalizeAgreementRegistryRecord({ projection_ready: false, record: null }), {
    projectionReady: false, record: null,
  });
  assert.throws(() => normalizeAgreementRegistryRecord({ projection_ready: false, record }), /incomplete projection marker/);
  assert.throws(() => normalizeAgreementRegistryRecord({ projection_ready: false, rows: [] }), /RPC envelope/);
});

test('rejects source snapshots, document identifiers, GSTIN, address and actor data', () => {
  for (const key of ['source_snapshot', 'document_asset_id', 'client_gstin', 'client_address', 'approved_by', 'created_by']) {
    assert.throws(() => normalizeAgreementRegistryRecord({
      projection_ready: true, record: { ...record, [key]: 'private' },
    }), /record fields/);
  }
  assert.throws(() => normalizeAgreementRegistryRecord({
    projection_ready: true,
    record: { ...record, versions: [{ ...record.versions[0], document_asset_id: 'private-key' }] },
  }), /version row fields/);
  assert.throws(() => normalizeAgreementRegistryRecord({
    projection_ready: true,
    record: { ...record, history: [{ ...record.history[0], actor_id: 'private-actor' }] },
  }), /history row fields/);
});

test('rejects invalid enums, money, dates, duplicate versions and missing current version', () => {
  for (const patch of [
    { status: 'Signed' },
    { agreement_type: 'Unknown' },
    { fee_rate_basis_points: 10001 },
    { fixed_fee_minor: -1 },
    { currency: 'INR₹' },
    { effective_date: '2026-02-30' },
    { expiry_date: '2025-12-31' },
    { current_version: 2 },
    { versions: [record.versions[0], record.versions[0]] },
  ]) {
    assert.throws(() => normalizeAgreementRegistryRecord({
      projection_ready: true, record: { ...record, ...patch },
    }));
  }
});
