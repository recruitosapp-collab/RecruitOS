import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePartnerRegistryRecord } from './partnerRegistryQuery.js';

test('normalizes one safe recruiter detail row', () => {
  const result = normalizePartnerRegistryRecord({
    projection_ready: true,
    total: 1,
    rows: [{ id: 'recruiter-1', recruiterCode: 'REC-001', status: 'Active', specialties: ['SaaS'], target: 8, createdAt: null, updatedAt: null }],
  }, 'recruiters');
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.recruiterCode, 'REC-001');
  assert.deepEqual(result.record.specialties, ['SaaS']);
  assert.equal(result.record.name, undefined);
});

test('normalizes one safe vendor detail row', () => {
  const result = normalizePartnerRegistryRecord({
    projection_ready: true,
    total: 1,
    rows: [{ id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar Talent', status: 'Active', specialty: 'IT', commissionPercent: 50, createdAt: null, updatedAt: null }],
  }, 'vendors');
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.companyName, 'Northstar Talent');
  assert.equal(result.record.commissionPercent, 50);
});

test('preserves only the explicit empty incomplete-projection marker', () => {
  assert.deepEqual(normalizePartnerRegistryRecord({
    projection_ready: false, total: 0, rows: [],
  }, 'vendors'), { record: null, projectionReady: false, source: 'workspace_compatibility' });
});

test('rejects extra PII fields and inconsistent detail counts', () => {
  assert.throws(() => normalizePartnerRegistryRecord({
    projection_ready: true, total: 1,
    rows: [{ id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar', status: 'Active', email: 'private@example.test' }],
  }, 'vendors'), /outside the public projection/i);
  assert.throws(() => normalizePartnerRegistryRecord({
    projection_ready: true, total: 2,
    rows: [{ id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar', status: 'Active' }],
  }, 'vendors'), /inconsistent record count/i);
  assert.throws(() => normalizePartnerRegistryRecord({
    projection_ready: true, total: 1, rows: [],
  }, 'vendors'), /inconsistent record count/i);
});
