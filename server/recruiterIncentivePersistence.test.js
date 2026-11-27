import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applyRecruiterIncentiveLifecycle } from './recruiterIncentiveLifecycle.js';
import { toRecruiterIncentivePersistenceRows } from './recruiterIncentivePersistence.js';

const at = '2026-11-26T12:00:00.000Z';
const workspace = () => ({
  workspaceData: {
    Recruiters: [{ id: 'recruiter-1', name: 'Asha', incentivePerPlacement: 1000, incentives: [] }],
    Placements: [{ id: 'placement-1', status: 'Joined', recruiterId: 'recruiter-1', candidateId: 'candidate-1', candidate: 'Candidate', role: 'Sales', client: 'Acme' }],
  },
});

test('maps server-stamped incentive and event records to tenant RPC row fields', () => {
  const next = workspace();
  next.workspaceData.Recruiters[0].incentives = [{
    id: 'inc-1', number: 'INC-2026-000001', placementId: 'placement-1', candidateId: 'candidate-1',
    amount: 750.25, currency: 'INR', dueDate: '2026-12-01', note: 'Joining', status: 'Draft',
  }];
  const lifecycle = applyRecruiterIncentiveLifecycle(next, workspace(), { id: 'owner-1', name: 'Owner' }, { at, idFactory: randomUUID });
  assert.equal(lifecycle.ok, true);
  const projection = toRecruiterIncentivePersistenceRows(lifecycle);
  assert.equal(projection.hasChanges, true);
  assert.equal(projection.incentiveRows[0].amount_minor, 75025);
  assert.equal(projection.incentiveRows[0].recruiter_record_id, 'recruiter-1');
  assert.equal(projection.incentiveRows[0].placement_id, 'placement-1');
  assert.equal(projection.incentiveRows[0].created_by, 'owner-1');
  assert.equal(projection.incentiveEventRows[0].action, 'created');
  assert.equal(projection.incentiveEventRows[0].to_status, 'Draft');
});

test('rejects mismatched event, actor, timestamp and unlinked incentive rows', () => {
  const next = workspace();
  next.workspaceData.Recruiters[0].incentives = [{
    id: 'inc-1', number: 'INC-2026-000001', placementId: 'placement-1', candidateId: 'candidate-1',
    amount: 100, status: 'Draft',
  }];
  const lifecycle = applyRecruiterIncentiveLifecycle(next, workspace(), { id: 'owner-1', name: 'Owner' }, { at, idFactory: randomUUID });
  assert.equal(lifecycle.ok, true);
  const changedEvent = structuredClone(lifecycle.events);
  changedEvent[0].actorId = 'other-user';
  assert.throws(() => toRecruiterIncentivePersistenceRows({ changedIncentives: lifecycle.changedIncentives, events: changedEvent }), /provenance/);
  assert.throws(() => toRecruiterIncentivePersistenceRows({ changedIncentives: lifecycle.changedIncentives, events: [] }), /matching changed records and events/);
});

test('rejects malformed amount, status, currency and duplicate event IDs', () => {
  const next = workspace();
  next.workspaceData.Recruiters[0].incentives = [{
    id: 'inc-1', number: 'INC-2026-000001', placementId: 'placement-1', candidateId: 'candidate-1',
    amount: 100, status: 'Draft',
  }];
  const lifecycle = applyRecruiterIncentiveLifecycle(next, workspace(), { id: 'owner-1', name: 'Owner' }, { at, idFactory: randomUUID });
  assert.equal(lifecycle.ok, true);
  const invalid = structuredClone(lifecycle.changedIncentives);
  invalid[0].incentive.currency = 'US';
  assert.throws(() => toRecruiterIncentivePersistenceRows({ changedIncentives: invalid, events: lifecycle.events }), /identity or audit metadata/);
  const two = workspace();
  two.workspaceData.Recruiters[0].incentives = [
    { id: 'inc-2', number: 'INC-2026-000002', placementId: 'placement-1', candidateId: 'candidate-1', amount: 100, status: 'Draft' },
    { id: 'inc-3', number: 'INC-2026-000003', placementId: 'placement-1', candidateId: 'candidate-1', amount: 200, status: 'Draft' },
  ];
  const twoCreated = applyRecruiterIncentiveLifecycle(two, workspace(), { id: 'owner-1', name: 'Owner' }, { at, idFactory: randomUUID });
  const duplicate = structuredClone(twoCreated.events);
  duplicate[1].id = duplicate[0].id;
  assert.throws(() => toRecruiterIncentivePersistenceRows({ changedIncentives: twoCreated.changedIncentives, events: duplicate }), /provenance/);
});
