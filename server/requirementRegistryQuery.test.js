import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listRequirementsFromWorkspace,
  normalizeRequirementRegistryPage,
  parseRequirementListQuery,
} from './requirementRegistryQuery.js';

test('parses bounded requirement search, status, priority, client, owner and due-date filters', () => {
  const parsed = parseRequirementListQuery(new URLSearchParams(
    'q=React&status=Interview&priority=High&clientId=client-1&recruiterId=rec-1&accountManagerId=am-1&dueFrom=2026-11-01&dueTo=2026-11-30&page=2&pageSize=10',
  ));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    query: 'React',
    status: 'Interview',
    priority: 'High',
    clientId: 'client-1',
    recruiterId: 'rec-1',
    accountManagerId: 'am-1',
    dueFrom: '2026-11-01',
    dueTo: '2026-11-30',
    page: 2,
    pageSize: 10,
    offset: 10,
  });
});

test('normalizes status and priority casing and treats All as no filter', () => {
  const parsed = parseRequirementListQuery(new URLSearchParams('status=interview&priority=high'));
  assert.equal(parsed.value.status, 'Interview');
  assert.equal(parsed.value.priority, 'High');
  const all = parseRequirementListQuery(new URLSearchParams('status=All&priority=All'));
  assert.equal(all.value.status, null);
  assert.equal(all.value.priority, null);
});

test('rejects oversized search, unknown status and priority filters', () => {
  assert.equal(parseRequirementListQuery(new URLSearchParams('q=' + 'x'.repeat(121))).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('status=Hired')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('priority=Urgent')).ok, false);
});

test('rejects invalid pagination and oversized record filters', () => {
  assert.equal(parseRequirementListQuery(new URLSearchParams('page=1.5')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('page=10001')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('pageSize=51')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('clientId=' + 'c'.repeat(129))).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('recruiterId=' + 'r'.repeat(129))).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('accountManagerId=' + 'a'.repeat(129))).ok, false);
});

test('validates calendar dates and due-date range ordering', () => {
  assert.equal(parseRequirementListQuery(new URLSearchParams('dueFrom=2026-02-29')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('dueTo=2026-13-01')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('dueFrom=2026-12-01&dueTo=2026-11-30')).ok, false);
  assert.equal(parseRequirementListQuery(new URLSearchParams('dueFrom=2024-02-29')).ok, true);
});

test('workspace compatibility reader searches role, client, location and skills with tenant-local filters', () => {
  const workspace = { requirements: [
    { id: 'job-1', role: 'React Engineer', client: 'Acme', location: 'Delhi', skills: ['React', 'SQL'], status: 'Open', priority: 'High', recruiterId: 'r1', accountManagerId: 'a1', dueDate: '2026-11-10' },
    { id: 'job-2', role: 'Java Engineer', client: 'Beta', location: 'Pune', skills: ['Java'], status: 'Interview', priority: 'Medium', recruiterId: 'r2', accountManagerId: 'a1', dueDate: '2026-11-20' },
    { id: 'job-3', role: 'React Analyst', client: 'Acme', location: 'Delhi', skills: ['React'], status: 'Interview', priority: 'High', recruiterId: 'r1', accountManagerId: 'a2', dueDate: '2026-12-10' },
  ] };
  const query = parseRequirementListQuery(new URLSearchParams(
    'q=react&status=Interview&priority=High&clientId=client-1&recruiterId=r1&accountManagerId=a2&dueFrom=2026-12-01',
  )).value;
  workspace.requirements[2].clientId = 'client-1';
  const result = listRequirementsFromWorkspace(workspace, query);
  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, 'job-3');
  assert.equal(result.source, 'workspace_compatibility');
});

test('workspace compatibility reader rejects missing and duplicate stable IDs', () => {
  const query = parseRequirementListQuery(new URLSearchParams()).value;
  assert.throws(() => listRequirementsFromWorkspace({ requirements: [{ role: 'No ID' }] }, query), /missing or duplicate ID/i);
  assert.throws(() => listRequirementsFromWorkspace({ requirements: [{ id: 'same' }, { id: 'same' }] }, query), /missing or duplicate ID/i);
});

test('workspace compatibility reader sorts deterministically and paginates by updated time then ID', () => {
  const workspace = { requirements: [
    { id: 'job-b', role: 'B', updatedAt: '2026-11-27T00:00:00.000Z' },
    { id: 'job-a', role: 'A', updatedAt: '2026-11-27T00:00:00.000Z' },
    { id: 'job-c', role: 'C', updatedAt: '2026-11-26T00:00:00.000Z' },
  ] };
  const query = parseRequirementListQuery(new URLSearchParams('page=2&pageSize=1')).value;
  const result = listRequirementsFromWorkspace(workspace, query);
  assert.equal(result.total, 3);
  assert.equal(result.rows[0].id, 'job-b');
  assert.equal(result.page, 2);
});

test('normalizes a relational page and preserves minor-unit salary precision', () => {
  const query = parseRequirementListQuery(new URLSearchParams('page=1&pageSize=2')).value;
  const normalized = normalizeRequirementRegistryPage({
    projection_ready: true,
    total: 1,
    rows: [{
      id: 'job-1', role: 'React Engineer', status: 'Open', priority: 'High', skills: ['React'],
      salaryMinMinor: '125000000', salaryMaxMinor: '180000000', candidateSubmissionCount: 2, interviewCount: 1,
    }],
  }, query);
  assert.equal(normalized.source, 'relational');
  assert.equal(normalized.rows[0].salaryMinMinor, '125000000');
  assert.equal(normalized.rows[0].candidateSubmissionCount, 2);
});

test('accepts an empty page beyond the current total without treating it as malformed', () => {
  const query = parseRequirementListQuery(new URLSearchParams('page=20&pageSize=25')).value;
  const result = normalizeRequirementRegistryPage({ projection_ready: true, total: 3, rows: [] }, query);
  assert.equal(result.total, 3);
  assert.deepEqual(result.rows, []);
});

test('rejects malformed and duplicate relational rows', () => {
  const query = parseRequirementListQuery(new URLSearchParams('page=1&pageSize=2')).value;
  assert.throws(() => normalizeRequirementRegistryPage({
    projection_ready: true, total: 1, rows: [{ id: 'job-1', role: 'R', status: 'Unknown', priority: 'High', skills: [] }],
  }, query), /invalid requirement row/i);
  assert.throws(() => normalizeRequirementRegistryPage({
    projection_ready: true, total: 2, rows: [
      { id: 'job-1', role: 'R1', status: 'Open', priority: 'High', skills: [] },
      { id: 'job-1', role: 'R2', status: 'Open', priority: 'High', skills: [] },
    ],
  }, query), /duplicate requirement IDs/i);
});

test('recognizes an incomplete relational projection without returning partial requirements', () => {
  const query = parseRequirementListQuery(new URLSearchParams()).value;
  const normalized = normalizeRequirementRegistryPage({ projection_ready: false, total: 0, rows: [] }, query);
  assert.equal(normalized.projectionReady, false);
  assert.equal(normalized.source, 'workspace_compatibility');
  assert.deepEqual(normalized.rows, []);
});
