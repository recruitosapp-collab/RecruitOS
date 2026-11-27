import test from 'node:test';
import assert from 'node:assert/strict';
import { toPlacementPersistenceRows } from './placementPersistence.js';

const at = '2026-11-26T14:00:00.000Z';
let sequence = 10;
const idFactory = () => '00000000-0000-4000-8000-' + String(sequence++).padStart(12, '0');
const actor = { id: 'owner-1', name: 'Workspace Owner', isOwner: true };

function placement(overrides = {}) {
  return {
    id: 'placement-1',
    recordCode: 'PLC-001',
    candidateId: 'candidate-1',
    candidate: 'Asha Rao',
    clientId: 'client-1',
    client: 'Acme India',
    requirementId: 'requirement-1',
    role: 'Account Executive',
    recruiterId: 'recruiter-1',
    recruiter: 'Riya',
    vendorId: '',
    vendor: '',
    status: 'Offer Draft',
    offerDate: '',
    joiningDate: '',
    offerAmount: '125000.50',
    fee: '10000',
    currency: 'INR',
    guaranteeDays: 90,
    guaranteeUntil: '',
    offerChecklist: [{ id: 'document-1', label: 'Offer letter', required: true, done: false }],
    offerChecklistHistory: [],
    replacementCaseStatus: 'Not applicable',
    replacementCaseHistory: [],
    ...overrides,
  };
}

function workspace(rows) {
  return {
    candidates: [{ id: 'candidate-1', name: 'Asha Rao' }],
    clients: [{ id: 'client-1', name: 'Acme India', company: 'Acme India' }],
    requirements: [{ id: 'requirement-1', role: 'Account Executive', clientId: 'client-1', client: 'Acme India' }],
    interviews: [],
    workspaceData: { Placements: rows, Recruiters: [{ id: 'recruiter-1', name: 'Riya' }], Vendors: [] },
  };
}

test('returns no relational write when placement snapshot is unchanged', () => {
  const row = placement();
  const result = toPlacementPersistenceRows({
    previousWorkspace: workspace([row]), workspace: workspace([row]), actor, at, idFactory,
  });
  assert.equal(result.hasChanges, false);
  assert.deepEqual(result.placementRows, []);
});

test('projects a new offer draft, structured checklist and server audit event', () => {
  const result = toPlacementPersistenceRows({
    previousWorkspace: workspace([]), workspace: workspace([placement()]), actor, at, idFactory,
  });
  assert.equal(result.hasChanges, true);
  assert.equal(result.placementRows.length, 1);
  assert.equal(result.placementRows[0].offer_amount_minor, 12500050);
  assert.equal(result.placementRows[0].fee_amount_minor, 1000000);
  assert.equal(result.placementRows[0].candidate_record_id, 'candidate-1');
  assert.equal(result.offerDocumentRows.length, 1);
  assert.equal(result.offerDocumentRows[0].is_completed, false);
});

test('projects joined placement guarantee terms and end date', () => {
  const row = placement({
    status: 'Joined',
    offerDate: '2026-11-01',
    joiningDate: '2026-11-15',
    guaranteeUntil: '2027-02-13',
  });
  const result = toPlacementPersistenceRows({
    previousWorkspace: workspace([]), workspace: workspace([row]), actor, at, idFactory,
  });
  assert.equal(result.guaranteeRows.length, 1);
  assert.equal(result.guaranteeRows[0].guarantee_start_date, '2026-11-15');
  assert.equal(result.guaranteeRows[0].guarantee_end_date, '2027-02-13');
  assert.equal(result.guaranteeRows[0].guarantee_days, 90);
  assert.equal(result.guaranteeRows[0].case_status, 'Not applicable');
});

test('projects offer-document and replacement events with original IDs for idempotent backfill', () => {
  const previous = placement({ status: 'Joined', offerDate: '2026-11-01', joiningDate: '2026-11-15', guaranteeUntil: '2027-02-13' });
  const next = placement({
    ...previous,
    offerChecklist: [{ id: 'document-1', label: 'Offer letter', required: true, done: true, completedAt: at, completedBy: actor.id }],
    offerChecklistHistory: [{ id: '00000000-0000-4000-8000-000000000001', action: 'document_completed', documentId: 'document-1', label: 'Offer letter', actorId: actor.id, actorName: actor.name, at }],
    replacementCaseStatus: 'Reported',
    replacementCaseId: 'case-1',
    replacementReportedAt: '2026-11-20',
    replacementOpenedAt: at,
    replacementOpenedBy: actor.id,
    replacementUpdatedAt: at,
    replacementUpdatedBy: actor.id,
    replacementReason: 'Candidate left before completing the agreed probation period.',
    requestedResolution: 'Replacement candidate',
    replacementCaseHistory: [{ id: '00000000-0000-4000-8000-000000000002', action: 'reported', fromStatus: 'Not applicable', toStatus: 'Reported', reason: 'Candidate left before completing the agreed probation period.', requestedResolution: 'Replacement candidate', note: '', resolutionNotes: '', actorId: actor.id, actorName: actor.name, at }],
  });
  const result = toPlacementPersistenceRows({
    previousWorkspace: workspace([previous]), workspace: workspace([next]), actor, at, idFactory,
  });
  assert.equal(result.offerDocumentEvents.length, 1);
  assert.equal(result.offerDocumentEvents[0].event_id, '00000000-0000-4000-8000-000000000001');
  assert.equal(result.guaranteeEvents.length, 1);
  assert.equal(result.guaranteeEvents[0].event_id, '00000000-0000-4000-8000-000000000002');
  assert.equal(result.guaranteeRows[0].case_status, 'Reported');
});

test('rejects changed legacy placements without stable candidate/client IDs', () => {
  const previous = placement();
  const next = placement({ candidateId: '' });
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([previous]), workspace: workspace([next]), actor, at, idFactory,
  }), /candidate and client record IDs/);
});

test('rejects candidate, client, requirement and recruiter IDs outside the workspace snapshot', () => {
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([]),
    workspace: workspace([placement({ candidateId: 'candidate-from-another-tenant' })]),
    actor, at, idFactory,
  }), /candidate ID must resolve/);
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([]),
    workspace: workspace([placement({ requirementId: 'requirement-from-another-tenant' })]),
    actor, at, idFactory,
  }), /requirement must belong/);
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([]),
    workspace: workspace([placement({ recruiterId: 'recruiter-from-another-tenant' })]),
    actor, at, idFactory,
  }), /recruiter ID must resolve/);
});

test('rejects unsafe currency and fractional minor-unit values', () => {
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([]), workspace: workspace([placement({ currency: 'INR!' })]), actor, at, idFactory,
  }), /ISO 4217/);
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([]), workspace: workspace([placement({ offerAmount: '10.001' })]), actor, at, idFactory,
  }), /two decimal places/);
});

test('prevents deleting placements with offer or replacement history', () => {
  const previous = placement({
    offerChecklistHistory: [{ id: '00000000-0000-4000-8000-000000000001', action: 'document_completed' }],
  });
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([previous]), workspace: workspace([]), actor, at, idFactory,
  }), /cannot be deleted/);
});

test('allows deleting an unjoined draft with no persisted event history', () => {
  const previous = placement();
  const result = toPlacementPersistenceRows({
    previousWorkspace: workspace([previous]), workspace: workspace([]), actor, at, idFactory,
  });
  assert.equal(result.hasChanges, true);
  assert.deepEqual(result.deletedPlacementIds, ['placement-1']);
});

test('rejects duplicate checklist IDs and labels before persistence', () => {
  const row = placement({
    offerChecklist: [
      { id: 'document-1', label: 'Offer letter', required: true, done: false },
      { id: 'document-1', label: 'Identity proof', required: true, done: false },
    ],
  });
  assert.throws(() => toPlacementPersistenceRows({
    previousWorkspace: workspace([]), workspace: workspace([row]), actor, at, idFactory,
  }), /IDs and labels must be present and unique/);
});
