import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applyRecruiterIncentiveLifecycle } from './recruiterIncentiveLifecycle.js';

const at = '2026-11-26T12:00:00.000Z';
const actor = { id: 'user-owner-1', name: 'Workspace Owner' };
const base = () => ({
  workspaceData: {
    Recruiters: [{ id: 'recruiter-1', name: 'Asha', incentivePerPlacement: 1000, incentives: [] }],
    Placements: [{
      id: 'placement-1', status: 'Joined', recruiterId: 'recruiter-1', candidateId: 'candidate-1',
      candidate: 'Candidate One', role: 'Account Executive', client: 'Acme', currency: 'INR',
    }],
  },
});
const draft = (overrides = {}) => ({
  id: 'inc-1', number: 'INC-2026-000001', placementId: 'placement-1', candidateId: 'candidate-1',
  amount: 750, currency: 'INR', dueDate: '2026-12-01', note: 'Joining incentive', status: 'Draft',
  ...overrides,
});
const withIncentives = (...items) => {
  const workspace = base();
  workspace.workspaceData.Recruiters[0].incentives = items;
  return workspace;
};
const run = (next, previous = base(), options = {}) => applyRecruiterIncentiveLifecycle(next, previous, actor, {
  at, idFactory: randomUUID, ...options,
});

test('creates a draft linked to a joined placement with server-owned attribution and event history', () => {
  const result = run(withIncentives(draft()));
  assert.equal(result.ok, true);
  const incentive = result.workspace.workspaceData.Recruiters[0].incentives[0];
  assert.equal(incentive.createdAt, at);
  assert.equal(incentive.createdBy, actor.id);
  assert.equal(incentive.createdByName, actor.name);
  assert.equal(incentive.updatedBy, actor.id);
  assert.equal(incentive.version, 1);
  assert.equal(incentive.history.length, 1);
  assert.equal(incentive.history[0].actorId, actor.id);
  assert.equal(result.events[0].action, 'created');
  assert.equal(result.events[0].toStatus, 'Draft');
  assert.equal(result.hasChanges, true);
});

test('rejects incentives for an unjoined placement or a different recruiter', () => {
  const unjoined = withIncentives(draft());
  unjoined.workspaceData.Placements[0].status = 'Offer Accepted';
  assert.match(run(unjoined, base()).error, /Joined placement/);
  const other = withIncentives(draft());
  other.workspaceData.Placements[0].recruiterId = 'recruiter-2';
  assert.match(run(other, base()).error, /owned by the selected recruiter/);
});

test('rejects candidate mismatch, invalid amounts, currency, date and note length', () => {
  assert.match(run(withIncentives(draft({ candidateId: 'candidate-2' }))).error, /candidate must match/);
  for (const amount of [0, -1, 'NaN', 10.001, Number.MAX_SAFE_INTEGER]) {
    assert.match(run(withIncentives(draft({ amount }))).error, /amount|range/i);
  }
  assert.match(run(withIncentives(draft({ currency: 'RUPEE' }))).error, /currency/);
  const mismatchedCurrency = withIncentives(draft({ currency: 'USD' }));
  assert.match(run(mismatchedCurrency).error, /match the linked placement currency/);
  assert.match(run(withIncentives(draft({ dueDate: '2026-02-30' }))).error, /calendar date/);
  assert.match(run(withIncentives(draft({ note: 'x'.repeat(501) }))).error, /500 characters/);
});

test('rejects client-supplied creator, timestamps, paid state and history', () => {
  assert.match(run(withIncentives(draft({ createdAt: at }))).error, /server-generated/);
  assert.match(run(withIncentives(draft({ history: [] }))).error, /server-generated/);
  assert.match(run(withIncentives(draft({ paidAt: at }))).error, /server-generated/);
});

test('rejects duplicate incentive IDs and reference numbers across recruiters', () => {
  const workspace = base();
  workspace.workspaceData.Recruiters.push({ id: 'recruiter-2', name: 'Ravi', incentives: [] });
  workspace.workspaceData.Recruiters[0].incentives = [draft()];
  workspace.workspaceData.Recruiters[1].incentives = [draft({ id: 'inc-2' })];
  assert.match(run(workspace).error, /reference numbers must be unique/);
});

test('enforces the configured per-placement cap across all incentive records', () => {
  const first = run(withIncentives(draft({ amount: 600 })));
  assert.equal(first.ok, true);
  const previous = first.workspace;
  const next = structuredClone(previous);
  next.workspaceData.Recruiters[0].incentives.push(draft({ id: 'inc-2', number: 'INC-2026-000002', amount: 500 }));
  assert.match(run(next, previous).error, /per-placement limit/);
});

test('allows only the next approval transition and stamps its event on the server', () => {
  const created = run(withIncentives(draft()));
  const previous = created.workspace;
  const next = structuredClone(previous);
  next.workspaceData.Recruiters[0].incentives[0].status = 'Pending Approval';
  const result = run(next, previous);
  assert.equal(result.ok, true);
  const incentive = result.workspace.workspaceData.Recruiters[0].incentives[0];
  assert.equal(incentive.history.length, 2);
  assert.equal(incentive.history[1].at, at);
  assert.equal(incentive.history[1].by, actor.name);
  assert.equal(incentive.history[1].actorId, actor.id);
  assert.equal(result.events[0].fromStatus, 'Draft');
  assert.equal(result.events[0].toStatus, 'Pending Approval');
});

test('rejects skipped status transitions and client-forged appended history', () => {
  const created = run(withIncentives(draft()));
  const skipped = structuredClone(created.workspace);
  skipped.workspaceData.Recruiters[0].incentives[0].status = 'Paid';
  assert.match(run(skipped, created.workspace).error, /Draft → Pending Approval/);
  const forged = structuredClone(created.workspace);
  forged.workspaceData.Recruiters[0].incentives[0].status = 'Pending Approval';
  forged.workspaceData.Recruiters[0].incentives[0].history.push({ status: 'Pending Approval', at, by: 'Attacker' });
  assert.match(run(forged, created.workspace).error, /history/);
});

test('stamps payment time only after Approved → Paid', () => {
  const created = run(withIncentives(draft()));
  const pending = structuredClone(created.workspace);
  pending.workspaceData.Recruiters[0].incentives[0].status = 'Pending Approval';
  const pendingResult = run(pending, created.workspace);
  const approved = structuredClone(pendingResult.workspace);
  approved.workspaceData.Recruiters[0].incentives[0].status = 'Approved';
  const approvedResult = run(approved, pendingResult.workspace);
  const paid = structuredClone(approvedResult.workspace);
  paid.workspaceData.Recruiters[0].incentives[0].status = 'Paid';
  const paidResult = run(paid, approvedResult.workspace);
  assert.equal(paidResult.ok, true);
  assert.equal(paidResult.workspace.workspaceData.Recruiters[0].incentives[0].paidAt, at);
  assert.equal(paidResult.events[0].fromStatus, 'Approved');
});

test('prevents deletion, reassignment and edits to immutable commercial details', () => {
  const created = run(withIncentives(draft()));
  const removed = base();
  assert.match(run(removed, created.workspace).error, /cannot be deleted/);
  const moved = structuredClone(created.workspace);
  moved.workspaceData.Recruiters.push({ id: 'recruiter-2', name: 'Ravi', incentives: moved.workspaceData.Recruiters[0].incentives });
  moved.workspaceData.Recruiters[0].incentives = [];
  assert.match(run(moved, created.workspace).error, /cannot be deleted|moved to another recruiter/);
  const changed = structuredClone(created.workspace);
  changed.workspaceData.Recruiters[0].incentives[0].amount = 500;
  assert.match(run(changed, created.workspace).error, /commercial details/);
});

test('preserves unchanged legacy incentives without blocking unrelated workspace saves', () => {
  const legacy = { id: 'legacy-1', number: '', placementId: 'old-placement', amount: 'invalid', status: 'Legacy' };
  const previous = withIncentives(legacy);
  const next = structuredClone(previous);
  next.workspaceData.Recruiters[0].name = 'Asha Updated';
  const result = run(next, previous);
  assert.equal(result.ok, true);
  assert.equal(result.hasChanges, false);
  assert.equal(result.workspace, next);
});

test('requires a server actor and a UUID event generator for new incentives', () => {
  const missingActor = applyRecruiterIncentiveLifecycle(withIncentives(draft()), base(), null, { at, idFactory: randomUUID });
  assert.equal(missingActor.status, 401);
  const invalidId = run(withIncentives(draft()), base(), { idFactory: () => 'not-a-uuid' });
  assert.equal(invalidId.status, 503);
});

test('locks joined placement status and recruiter/candidate attribution after an incentive exists', () => {
  const created = run(withIncentives(draft()));
  const changed = structuredClone(created.workspace);
  changed.workspaceData.Placements[0].status = 'Replacement';
  assert.match(run(changed, created.workspace).error, /placement linked to a recruiter incentive cannot be changed/);
  const reassigned = structuredClone(created.workspace);
  reassigned.workspaceData.Placements[0].recruiterId = 'recruiter-2';
  assert.match(run(reassigned, created.workspace).error, /placement linked to a recruiter incentive cannot be changed/);
});

test('allows non-attribution placement edits while preserving an existing incentive', () => {
  const created = run(withIncentives(draft()));
  const changed = structuredClone(created.workspace);
  changed.workspaceData.Placements[0].notes = 'Updated operational note';
  const result = run(changed, created.workspace);
  assert.equal(result.ok, true);
  assert.equal(result.hasChanges, false);
});
