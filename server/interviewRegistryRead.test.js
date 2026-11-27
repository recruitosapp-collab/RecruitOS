import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  listInterviewsFromWorkspace,
  normalizeInterviewRegistryPage,
  parseInterviewListQuery,
} from './interviewRegistryQuery.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const interview = (overrides = {}) => ({
  id: 'interview-1',
  recordCode: 'INT-0001',
  candidateId: 'candidate-1',
  candidate: 'Candidate One',
  candidateCode: 'CAN-001',
  requirementId: 'job-1',
  clientId: 'client-1',
  client: 'Client One',
  role: 'Sales Manager',
  round: 'Round 1',
  date: '2026-11-27',
  time: '10:30',
  timeZone: 'Asia/Kolkata',
  durationMinutes: 60,
  type: 'Video',
  interviewer: 'Hiring Manager',
  meetingLink: 'https://meet.example.test/room/1',
  status: 'Scheduled',
  outcome: '',
  feedback: '',
  followUpDate: '',
  history: [],
  ...overrides,
});
const query = (values = {}) => parseInterviewListQuery(new URLSearchParams(values));

test('interview query parser accepts bounded search, workflow and date filters', () => {
  const parsed = query({
    q: 'Candidate One',
    status: 'scheduled',
    outcome: 'Positive',
    type: 'video',
    candidateId: 'candidate-1',
    requirementId: 'job-1',
    interviewer: 'Hiring Manager',
    dateFrom: '2026-11-01',
    dateTo: '2026-11-30',
    page: '2',
    pageSize: '10',
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    query: 'Candidate One',
    status: 'Scheduled',
    outcome: 'Positive',
    type: 'Video',
    candidateId: 'candidate-1',
    requirementId: 'job-1',
    interviewer: 'Hiring Manager',
    dateFrom: '2026-11-01',
    dateTo: '2026-11-30',
    page: 2,
    pageSize: 10,
    offset: 10,
  });
});

test('interview query parser rejects invalid enums, impossible dates and reversed ranges', () => {
  assert.match(query({ status: 'Booked' }).error, /status filter is invalid/);
  assert.match(query({ outcome: 'Maybe' }).error, /outcome filter is invalid/);
  assert.match(query({ type: 'Chat' }).error, /type filter is invalid/);
  assert.match(query({ dateFrom: '2026-02-30' }).error, /valid calendar date/);
  assert.match(query({ dateFrom: '2026-11-30', dateTo: '2026-11-01' }).error, /cannot be later/);
});

test('interview query parser bounds page sizes, offsets, identifiers and free text', () => {
  assert.match(query({ pageSize: '51' }).error, /outside the allowed range/);
  assert.match(query({ page: '10001', pageSize: '50' }).error, /outside the allowed range/);
  assert.match(query({ candidateId: 'x'.repeat(129) }).error, /relationship or interviewer/);
  assert.match(query({ q: 'x'.repeat(121) }).error, /cannot exceed 120/);
});

test('workspace compatibility reader applies filters and stable date/id pagination', () => {
  const workspace = {
    interviews: [
      interview({ id: 'interview-b', date: '2026-11-27', time: '10:30' }),
      interview({ id: 'interview-a', date: '2026-11-27', time: '10:30' }),
      interview({ id: 'interview-old', date: '2026-11-20', time: '09:00', status: 'Completed', outcome: 'Positive' }),
    ],
  };
  const parsed = query({ status: 'Scheduled', page: '1', pageSize: '1' });
  const page = listInterviewsFromWorkspace(workspace, parsed.value);
  assert.equal(page.total, 2);
  assert.equal(page.rows[0].id, 'interview-a');
  assert.equal(page.projectionReady, false);
  assert.equal(page.source, 'workspace_compatibility');
});

test('workspace compatibility reader filters by candidate, interviewer and date range', () => {
  const workspace = { interviews: [
    interview({ id: 'interview-1' }),
    interview({ id: 'interview-2', candidateId: 'candidate-2', interviewer: 'Other Panelist', date: '2026-12-01' }),
  ] };
  const parsed = query({ candidateId: 'candidate-1', interviewer: 'hiring manager', dateFrom: '2026-11-01', dateTo: '2026-11-30' });
  const page = listInterviewsFromWorkspace(workspace, parsed.value);
  assert.equal(page.total, 1);
  assert.equal(page.rows[0].id, 'interview-1');
});

test('workspace compatibility reader rejects missing and duplicate interview identities', () => {
  assert.throws(() => listInterviewsFromWorkspace({ interviews: [interview(), interview()] }, query().value), /missing or duplicate ID/);
  assert.throws(() => listInterviewsFromWorkspace({ interviews: [{ ...interview(), id: '' }] }, query().value), /missing or duplicate ID/);
});

test('relational response normalizer accepts a bounded row and immutable event history', () => {
  const page = normalizeInterviewRegistryPage({
    projection_ready: true,
    total: 1,
    rows: [{
      ...interview(),
      history: [{ id: 'event-1', action: 'scheduled', actorId: 'owner-1', actorName: 'Owner', at: '2026-11-26T09:00:00.000Z', changes: [], from: {}, to: {} }],
    }],
  }, query().value);
  assert.equal(page.projectionReady, true);
  assert.equal(page.rows[0].candidateId, 'candidate-1');
  assert.equal(page.rows[0].history[0].actorId, 'owner-1');
});

test('relational response normalizer rejects incomplete projections and malformed rows', () => {
  assert.throws(() => normalizeInterviewRegistryPage({ projection_ready: false, total: 1, rows: [] }, query().value), /inconsistent compatibility marker/);
  assert.throws(() => normalizeInterviewRegistryPage({
    projection_ready: true, total: 1, rows: [{ ...interview(), status: 'Forged' }],
  }, query().value), /invalid interview row/);
  assert.throws(() => normalizeInterviewRegistryPage({
    projection_ready: true, total: 1, rows: [{ ...interview(), date: '2026-02-30' }],
  }, query().value), /invalid interview date/);
});

test('interview read migration is tenant-scoped, service-role-only and indexed', () => {
  const sql = read('../supabase/migrations/20261127072000_recruitos_interview_registry_read_api.sql');
  assert.match(sql, /create or replace function public\.recruitos_list_interview_registry/i);
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /auth\.role\(\).*service_role/i);
  assert.match(sql, /where tenant_id = p_tenant_id/i);
  assert.match(sql, /for share/i);
  assert.match(sql, /interviews_tenant_search_gin_idx/i);
  assert.match(sql, /interviews_tenant_schedule_order_idx/i);
  assert.match(sql, /interviews_tenant_local_date_idx/i);
  assert.match(sql, /interviews_tenant_type_start_idx/i);
  assert.match(sql, /interviews_tenant_requirement_start_idx/i);
  assert.match(sql, /grant execute on function public\.recruitos_list_interview_registry[\s\S]*to service_role/i);
  assert.doesNotMatch(sql, /grant execute on function public\.recruitos_list_interview_registry[^;]*to (public|anon|authenticated)/i);
});

test('Node and Worker interview read routes authorize before tenant-scoped persistence', () => {
  const node = read('./index.js');
  const cloud = read('./cloudStore.js');
  const worker = read('../worker-api/workspaceRoutes.js');
  const tenant = read('../worker-api/tenantStore.js');
  const nodeStart = node.indexOf("url.searchParams.get('view') === 'interviews'");
  const workerStart = worker.indexOf("url.searchParams.get('view') === 'interviews'");
  assert.ok(nodeStart >= 0 && workerStart >= 0);
  const nodeRoute = node.slice(nodeStart, nodeStart + 1300);
  const workerRoute = worker.slice(workerStart, workerStart + 1300);
  assert.ok(nodeRoute.indexOf("roleCan(actor, 'Interviews')") < nodeRoute.indexOf('readCloudInterviewRegistry'));
  assert.ok(workerRoute.indexOf("roleCan(actor, roles, 'Interviews')") < workerRoute.indexOf('stores.listInterviewRegistry'));
  assert.match(cloud, /p_tenant_id: tenantId/);
  assert.match(tenant, /p_tenant_id: tenant/);
  assert.match(tenant, /recruitos_list_interview_registry/);
  assert.doesNotMatch(tenant, /p_tenant_id:\s*query\./);
});
