import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listCandidatesFromWorkspace,
  normalizeCandidateRegistryPage,
  parseCandidateListQuery,
} from './candidateRegistryQuery.js';

test('parses bounded candidate search, status, ownership and page filters', () => {
  const parsed = parseCandidateListQuery(new URLSearchParams('q=React&status=Interview&recruiterId=rec-1&vendorId=ven-1&page=2&pageSize=10'));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    query: 'React',
    status: 'Interview',
    recruiterId: 'rec-1',
    vendorId: 'ven-1',
    page: 2,
    pageSize: 10,
    offset: 10,
  });
});

test('normalizes status casing and treats All as no status filter', () => {
  assert.equal(parseCandidateListQuery(new URLSearchParams('status=interview')).value.status, 'Interview');
  assert.equal(parseCandidateListQuery(new URLSearchParams('status=All')).value.status, null);
});

test('rejects oversized search and invalid status filters', () => {
  assert.equal(parseCandidateListQuery(new URLSearchParams('q=' + 'x'.repeat(121))).ok, false);
  assert.equal(parseCandidateListQuery(new URLSearchParams('status=Hired')).ok, false);
});

test('rejects fractional, out-of-range and oversized pagination before querying storage', () => {
  assert.equal(parseCandidateListQuery(new URLSearchParams('page=1.5')).ok, false);
  assert.equal(parseCandidateListQuery(new URLSearchParams('page=10001')).ok, false);
  assert.equal(parseCandidateListQuery(new URLSearchParams('pageSize=51')).ok, false);
  assert.equal(parseCandidateListQuery(new URLSearchParams('page=10000&pageSize=50')).ok, true);
});

test('rejects oversized recruiter and vendor filter identifiers', () => {
  assert.equal(parseCandidateListQuery(new URLSearchParams('recruiterId=' + 'r'.repeat(129))).ok, false);
  assert.equal(parseCandidateListQuery(new URLSearchParams('vendorId=' + 'v'.repeat(129))).ok, false);
});

test('workspace compatibility reader searches skills and applies tenant-local ownership filters', () => {
  const workspace = { candidates: [
    { id: '1', name: 'Asha', skills: ['React', 'SQL'], status: 'Sourced', recruiterId: 'r1', vendorId: 'v1', createdAt: '2026-11-26T00:00:00.000Z' },
    { id: '2', name: 'Mira', skills: ['Java'], status: 'Interview', recruiterId: 'r2', vendorId: 'v1', createdAt: '2026-11-27T00:00:00.000Z' },
    { id: '3', name: 'Nisha', skills: ['React'], status: 'Interview', recruiterId: 'r1', vendorId: 'v2', createdAt: '2026-11-25T00:00:00.000Z' },
  ] };
  const query = parseCandidateListQuery(new URLSearchParams('q=react&status=Interview&recruiterId=r1')).value;
  const result = listCandidatesFromWorkspace(workspace, query);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, '3');
  assert.equal(result.source, 'workspace_compatibility');
});

test('workspace compatibility reader rejects records without stable IDs', () => {
  const query = parseCandidateListQuery(new URLSearchParams()).value;
  assert.throws(() => listCandidatesFromWorkspace({ candidates: [{ name: 'Legacy without ID' }] }, query), /missing or duplicate ID/i);
  assert.throws(() => listCandidatesFromWorkspace({ candidates: [{ id: 'same' }, { id: 'same' }] }, query), /missing or duplicate ID/i);
});

test('workspace compatibility reader sorts deterministically and paginates', () => {
  const workspace = { candidates: [
    { id: 'b', name: 'B', createdAt: '2026-11-27T00:00:00.000Z' },
    { id: 'a', name: 'A', createdAt: '2026-11-27T00:00:00.000Z' },
    { id: 'c', name: 'C', createdAt: '2026-11-26T00:00:00.000Z' },
  ] };
  const query = parseCandidateListQuery(new URLSearchParams('page=2&pageSize=1')).value;
  const result = listCandidatesFromWorkspace(workspace, query);
  assert.equal(result.total, 3);
  assert.equal(result.rows[0].id, 'b');
  assert.equal(result.page, 2);
});

test('normalizes a relational page and rejects malformed or duplicate rows', () => {
  const query = parseCandidateListQuery(new URLSearchParams('page=1&pageSize=2')).value;
  const normalized = normalizeCandidateRegistryPage({
    projection_ready: true,
    total: 1,
    rows: [{ id: 'candidate-1', name: 'Asha', status: 'Sourced', skills: ['React'] }],
  }, query);
  assert.equal(normalized.source, 'relational');
  assert.equal(normalized.rows[0].skills[0], 'React');
  assert.throws(() => normalizeCandidateRegistryPage({
    projection_ready: true,
    total: 2,
    rows: [
      { id: 'candidate-1', name: 'Asha', status: 'Sourced' },
      { id: 'candidate-1', name: 'Duplicate', status: 'Sourced' },
    ],
  }, query), /duplicate candidate IDs/i);
});

test('rejects a relational page whose rows extend beyond the reported total', () => {
  const query = parseCandidateListQuery(new URLSearchParams('page=2&pageSize=10')).value;
  assert.throws(() => normalizeCandidateRegistryPage({
    projection_ready: true,
    total: 1,
    rows: [{ id: 'candidate-1', name: 'Asha', status: 'Sourced' }],
  }, query), /invalid page size/i);
});

test('accepts an empty relational page when the requested offset is beyond the filtered total', () => {
  const query = parseCandidateListQuery(new URLSearchParams('page=4&pageSize=10')).value;
  const normalized = normalizeCandidateRegistryPage({ projection_ready: true, total: 2, rows: [] }, query);
  assert.equal(normalized.total, 2);
  assert.deepEqual(normalized.rows, []);
  assert.equal(normalized.page, 4);
});

test('recognizes an incomplete relational projection without returning a partial register', () => {
  const query = parseCandidateListQuery(new URLSearchParams()).value;
  const normalized = normalizeCandidateRegistryPage({ projection_ready: false, total: 0, rows: [] }, query);
  assert.equal(normalized.projectionReady, false);
  assert.equal(normalized.source, 'workspace_compatibility');
  assert.deepEqual(normalized.rows, []);
});
