import assert from 'node:assert/strict';
import test from 'node:test';
import { listPartnerRegistryFromWorkspace, normalizePartnerRegistryPage, parsePartnerRegistryQuery } from './partnerRegistryQuery.js';

const recruiters = [
  { id: 'recruiter-1', recruiterCode: 'REC-001', name: 'Private Recruiter Name', email: 'private@example.test', status: 'Active', specialties: ['SaaS', 'BFSI'], target: 8, updatedAt: '2026-11-27T10:00:00.000Z' },
  { id: 'recruiter-2', recruiterCode: 'REC-002', name: 'Another Private Name', status: 'Inactive', specialties: ['Healthcare'], target: 4, updatedAt: '2026-11-26T10:00:00.000Z' },
];
const vendors = [
  { id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar Talent', name: 'Private Vendor Contact', email: 'contact@example.test', gstin: 'PRIVATE', status: 'Active', specialty: 'IT', commissionPercent: 50, updatedAt: '2026-11-27T10:00:00.000Z' },
  { id: 'vendor-2', vendorCode: 'VEN-002', companyName: 'Bluebird Staffing', status: 'Pending', specialty: 'BFSI', commissionPercent: 40, updatedAt: '2026-11-26T10:00:00.000Z' },
];
const workspace = { workspaceData: { Recruiters: recruiters, Vendors: vendors } };

test('parses bounded recruiter and vendor queries with a fixed view', () => {
  const recruiter = parsePartnerRegistryQuery(new URLSearchParams('q=REC-001&status=Active&page=2&pageSize=10'), 'recruiters');
  assert.equal(recruiter.ok, true);
  assert.deepEqual(recruiter.value, { view: 'recruiters', query: 'REC-001', status: 'Active', page: 2, pageSize: 10, offset: 10 });
  const vendor = parsePartnerRegistryQuery(new URLSearchParams('q=Northstar'), 'vendors');
  assert.equal(vendor.ok, true);
  assert.equal(vendor.value.view, 'vendors');
  assert.equal(vendor.value.pageSize, 25);
});

test('rejects invalid views, overlong search/status and excessive offsets', () => {
  assert.equal(parsePartnerRegistryQuery(new URLSearchParams(), 'invoices').ok, false);
  assert.equal(parsePartnerRegistryQuery(new URLSearchParams('q=' + 'x'.repeat(121)), 'vendors').ok, false);
  assert.equal(parsePartnerRegistryQuery(new URLSearchParams('status=' + 'x'.repeat(65)), 'recruiters').ok, false);
  assert.equal(parsePartnerRegistryQuery(new URLSearchParams('page=10001&pageSize=50'), 'vendors').ok, false);
});

test('recruiter compatibility reads filter by safe code and specialties and omit personal fields', () => {
  const parsed = parsePartnerRegistryQuery(new URLSearchParams('q=REC-001 SaaS&status=Active'), 'recruiters');
  const page = listPartnerRegistryFromWorkspace(workspace, parsed.value);
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].recruiterCode, 'REC-001');
  assert.deepEqual(page.rows[0].specialties, ['SaaS', 'BFSI']);
  assert.equal(page.rows[0].name, undefined);
  assert.equal(page.rows[0].email, undefined);
  assert.equal(page.source, 'workspace_compatibility');
});

test('vendor compatibility reads search company and specialty but omit contact and tax data', () => {
  const parsed = parsePartnerRegistryQuery(new URLSearchParams('q=Northstar IT'), 'vendors');
  const page = listPartnerRegistryFromWorkspace(workspace, parsed.value);
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].companyName, 'Northstar Talent');
  assert.equal(page.rows[0].vendorCode, 'VEN-001');
  assert.equal(page.rows[0].name, undefined);
  assert.equal(page.rows[0].email, undefined);
  assert.equal(page.rows[0].gstin, undefined);
});

test('vendor search cannot match a private contact name', () => {
  const parsed = parsePartnerRegistryQuery(new URLSearchParams('q=Private Vendor Contact'), 'vendors');
  assert.equal(listPartnerRegistryFromWorkspace(workspace, parsed.value).total, 0);
});

test('rejects duplicate partner IDs and duplicate tenant codes', () => {
  const parsed = parsePartnerRegistryQuery(new URLSearchParams(), 'vendors');
  assert.throws(() => listPartnerRegistryFromWorkspace({ workspaceData: { Vendors: [vendors[0], { ...vendors[1], id: 'vendor-1' }] } }, parsed.value), /duplicate IDs/i);
  assert.throws(() => listPartnerRegistryFromWorkspace({ workspaceData: { Vendors: [vendors[0], { ...vendors[1], vendorCode: 'VEN-001' }] } }, parsed.value), /duplicate codes/i);
});

test('normalizes a safe database page and derives bounded pagination metadata', () => {
  const query = parsePartnerRegistryQuery(new URLSearchParams('page=2'), 'recruiters').value;
  const page = normalizePartnerRegistryPage({ projection_ready: true, total: 30, rows: [{ id: 'recruiter-1', recruiterCode: 'REC-001', status: 'Active', specialties: ['SaaS'], target: 8 }] }, query);
  assert.equal(page.projectionReady, true);
  assert.equal(page.source, 'relational');
  assert.equal(page.page, 2);
  assert.equal(page.pageSize, 25);
  assert.equal(page.total, 30);
});

test('rejects PII fields from the database projection instead of relying only on Worker filtering', () => {
  const query = parsePartnerRegistryQuery(new URLSearchParams(), 'vendors').value;
  assert.throws(() => normalizePartnerRegistryPage({
    projection_ready: true, total: 1,
    rows: [{ id: 'vendor-1', vendorCode: 'VEN-001', companyName: 'Northstar', name: 'Private Contact' }],
  }, query), /outside the public projection/i);
});

test('rejects invalid commission rates, timestamps and non-string specialties', () => {
  const vendorQuery = parsePartnerRegistryQuery(new URLSearchParams(), 'vendors').value;
  assert.throws(() => listPartnerRegistryFromWorkspace({ workspaceData: { Vendors: [{ id: 'vendor-1', commissionPercent: 101 }] } }, vendorQuery), /invalid public fields/i);
  const recruiterQuery = parsePartnerRegistryQuery(new URLSearchParams(), 'recruiters').value;
  assert.throws(() => listPartnerRegistryFromWorkspace({ workspaceData: { Recruiters: [{ id: 'recruiter-1', specialties: [1] }] } }, recruiterQuery), /invalid specialties/i);
  assert.throws(() => listPartnerRegistryFromWorkspace({ workspaceData: { Recruiters: [{ id: 'recruiter-1', updatedAt: 'not-a-date' }] } }, recruiterQuery), /invalid timestamp/i);
});

test('returns a deterministic newest-first page with an ID tie breaker', () => {
  const query = parsePartnerRegistryQuery(new URLSearchParams('pageSize=1'), 'vendors').value;
  const rows = [
    { id: 'z-vendor', vendorCode: 'VEN-Z', companyName: 'Zeta', updatedAt: '2026-11-27T10:00:00.000Z' },
    { id: 'a-vendor', vendorCode: 'VEN-A', companyName: 'Alpha', updatedAt: '2026-11-27T10:00:00.000Z' },
  ];
  assert.equal(listPartnerRegistryFromWorkspace({ workspaceData: { Vendors: rows } }, query).rows[0].id, 'a-vendor');
});


test('rejects a normalized partner detail response for a different record ID', async () => {
  const { normalizePartnerRegistryRecord } = await import('./partnerRegistryQuery.js');
  const result = {
    projection_ready: true,
    total: 1,
    rows: [{ id: 'vendor-foreign', vendorCode: 'VEN-X', companyName: 'Foreign', status: 'Active', specialty: 'IT', commissionPercent: 50, createdAt: null, updatedAt: null }],
  };
  assert.throws(() => normalizePartnerRegistryRecord(result, 'vendors', 'vendor-expected'), /mismatched record ID/i);
});
