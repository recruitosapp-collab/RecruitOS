import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyOfferDocumentLifecycle } from './offerDocumentLifecycle.js';

const owner = { id: 'owner-1', name: 'Agency Owner', isOwner: true };
const recruiter = { id: 'recruiter-1', name: 'Recruiter One', isOwner: false };
const at = '2026-11-26T08:30:00.000Z';
let nextGeneratedId = 0;
const baseWorkspace = () => ({
  clients: [{ id: 'client-1', company: 'Northstar' }],
  candidates: [{ id: 'candidate-1', name: 'Asha Rao' }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', client: 'Northstar', role: 'Engineer' }],
  interviews: [],
  workspaceData: {
    Agreements: [],
    Placements: [],
    Invoices: [],
    Collections: [],
    Recruiters: [{ id: 'recruiter-1', name: 'Recruiter One' }],
    Vendors: [{ id: 'vendor-1', name: 'Partner One' }],
  },
});
const draft = (overrides = {}) => ({
  id: 'placement-1',
  recordCode: 'PLC-0001',
  candidateId: 'candidate-1',
  candidate: 'Asha Rao',
  clientId: 'client-1',
  client: 'Northstar',
  requirementId: 'requirement-1',
  role: 'Engineer',
  recruiterId: 'recruiter-1',
  recruiter: 'Recruiter One',
  vendorId: 'vendor-1',
  vendor: 'Partner One',
  offerDate: '',
  offerAmount: 0,
  fee: 0,
  joiningDate: '',
  guaranteeDays: 90,
  guaranteeUntil: '',
  status: 'Offer Draft',
  ...overrides,
});
const withPlacement = (item, workspace = baseWorkspace()) => ({
  ...workspace,
  workspaceData: { ...workspace.workspaceData, Placements: [item] },
});
function run(next, previous = null, actor = owner, time = at) {
  return applyOfferDocumentLifecycle(next, previous, actor, {
    at: time,
    idFactory: () => 'generated-' + (++nextGeneratedId),
  });
}
function advance(result, status, overrides = {}) {
  const next = structuredClone(result.workspace);
  next.workspaceData.Placements[0] = { ...next.workspaceData.Placements[0], ...overrides, status };
  return next;
}

test('creates the seven default required documents for a new offer draft with server IDs', () => {
  const result = run(withPlacement(draft()));
  assert.equal(result.ok, true);
  const items = result.workspace.workspaceData.Placements[0].offerChecklist;
  assert.equal(items.length, 7);
  assert.equal(new Set(items.map((item) => item.id)).size, 7);
  assert.ok(items.every((item) => item.required === true && item.done === false));
  assert.ok(items.every((item) => item.completedAt === '' && item.completedBy === ''));
});

test('requires new placements in an active workspace to start at Offer Draft and use tenant-local candidate/client IDs', () => {
  const existingWorkspace = baseWorkspace();
  assert.match(run(withPlacement(draft({ status: 'Joined' })), existingWorkspace).error, /must start at Offer Draft/);
  assert.match(run(withPlacement(draft({ candidateId: 'missing' })), existingWorkspace).error, /candidate record in this workspace/);
  assert.match(run(withPlacement(draft({ clientId: 'missing' })), existingWorkspace).error, /client record in this workspace/);
  assert.match(run(withPlacement(draft({ requirementId: 'missing' })), existingWorkspace).error, /requirement/);
});

test('allows an owner to bootstrap-import a legacy joined placement into an empty workspace using unambiguous names', () => {
  const imported = {
    clients: [{ id: 'client-1', company: 'Northstar' }],
    candidates: [{ id: 'candidate-1', name: 'Asha Rao' }],
    requirements: [],
    interviews: [],
    workspaceData: {
      Placements: [draft({ candidateId: '', clientId: '', requirementId: '', recruiterId: '', vendorId: '', status: 'Joined', joiningDate: '2026-01-01', offerChecklist: undefined })],
      Recruiters: [],
      Vendors: [],
    },
  };
  const result = run(imported, null, owner);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Placements[0].status, 'Joined');
});

test('rejects a requirement that belongs to a different client', () => {
  const workspace = baseWorkspace();
  workspace.clients.push({ id: 'client-2', company: 'Other Client' });
  workspace.requirements[0] = { id: 'requirement-1', clientId: 'client-2', client: 'Other Client', role: 'Engineer' };
  assert.match(run(withPlacement(draft(), workspace)).error, /selected client and role/);
});

test('validates offer dates and positive salary before extending or accepting an offer', () => {
  const created = run(withPlacement(draft()));
  assert.equal(created.ok, true);
  const invalidDate = advance(created, 'Offer Extended', { offerDate: '2026-02-30', offerAmount: 1200000 });
  assert.match(run(invalidDate, created.workspace).error, /valid calendar date/);
  const invalidSalary = advance(created, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 0 });
  assert.match(run(invalidSalary, created.workspace).error, /positive offered salary/);
  const fractionalSalary = advance(created, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 1200000.001 });
  assert.match(run(fractionalSalary, created.workspace).error, /two decimal places/);
});

test('enforces Offer Draft → Offer Extended → Offer Accepted → Joined', () => {
  const created = run(withPlacement(draft()));
  const skipped = advance(created, 'Offer Accepted', { offerDate: '2026-11-01', offerAmount: 1200000 });
  assert.match(run(skipped, created.workspace).error, /must move Offer Draft/);
  const extended = run(advance(created, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 1200000 }), created.workspace);
  assert.equal(extended.ok, true);
  const accepted = run(advance(extended, 'Offer Accepted'), extended.workspace);
  assert.equal(accepted.ok, true);
  const joined = advance(accepted, 'Joined', { joiningDate: '2026-11-26' });
  assert.match(run(joined, accepted.workspace).error, /Complete every required offer document/);
});

test('server stamps completion actor and time and appends an immutable checklist event', () => {
  const created = run(withPlacement(draft()));
  const next = advance(created, 'Offer Draft');
  next.workspaceData.Placements[0].offerChecklist[0] = {
    ...next.workspaceData.Placements[0].offerChecklist[0],
    done: true,
    completedAt: '2000-01-01T00:00:00.000Z',
    completedBy: 'forged-user',
  };
  const completed = run(next, created.workspace, recruiter, at);
  assert.equal(completed.ok, true);
  const saved = completed.workspace.workspaceData.Placements[0];
  assert.equal(saved.offerChecklist[0].completedAt, at);
  assert.equal(saved.offerChecklist[0].completedBy, recruiter.id);
  assert.equal(saved.offerChecklistHistory.length, 1);
  assert.equal(saved.offerChecklistHistory[0].actorId, recruiter.id);
  assert.equal(saved.offerChecklistHistory[0].action, 'document_completed');
});

test('rejects pre-completed new documents and forged metadata on incomplete documents', () => {
  const requested = draft({ offerChecklist: [{ label: 'Offer letter', required: true, done: true }] });
  assert.match(run(withPlacement(requested)).error, /cannot be marked complete before they are saved/);
  const forged = draft({ offerChecklist: [{ label: 'Offer letter', required: true, done: false, completedAt: at, completedBy: owner.id }] });
  assert.match(run(withPlacement(forged)).error, /cannot contain completion metadata/);
});

test('locks document definitions after an offer is extended', () => {
  const created = run(withPlacement(draft()));
  const extended = run(advance(created, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 1200000 }), created.workspace);
  assert.equal(extended.ok, true);
  const renamed = structuredClone(extended.workspace);
  renamed.workspaceData.Placements[0].offerChecklist[0].label = 'Renamed offer letter';
  assert.match(run(renamed, extended.workspace).error, /definitions are locked/);
  const removed = structuredClone(extended.workspace);
  removed.workspaceData.Placements[0].offerChecklist.pop();
  assert.match(run(removed, extended.workspace).error, /cannot be removed/);
  const added = structuredClone(extended.workspace);
  added.workspaceData.Placements[0].offerChecklist.push({ label: 'New document', required: true, done: false });
  assert.match(run(added, extended.workspace).error, /cannot be added/);
});

test('does not allow completed documents to be reopened or their completion metadata rewritten', () => {
  const created = run(withPlacement(draft()));
  const next = advance(created, 'Offer Draft');
  next.workspaceData.Placements[0].offerChecklist[0].done = true;
  const completed = run(next, created.workspace);
  assert.equal(completed.ok, true);
  const reopened = structuredClone(completed.workspace);
  reopened.workspaceData.Placements[0].offerChecklist[0].done = false;
  assert.match(run(reopened, completed.workspace).error, /cannot be reopened/);
  const forged = structuredClone(completed.workspace);
  forged.workspaceData.Placements[0].offerChecklist[0].completedBy = 'another-user';
  assert.match(run(forged, completed.workspace).error, /cannot be rewritten/);
});

test('blocks joining until all required documents are complete but ignores optional documents', () => {
  const created = run(withPlacement(draft()));
  const optional = structuredClone(created.workspace);
  optional.workspaceData.Placements[0].offerChecklist.push({ label: 'Optional reference', required: false, done: false });
  const updated = run(optional, created.workspace);
  assert.equal(updated.ok, true);
  const extended = run(advance(updated, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 1200000 }), updated.workspace);
  const accepted = run(advance(extended, 'Offer Accepted'), extended.workspace);
  const joining = advance(accepted, 'Joined', { joiningDate: '2026-11-26' });
  joining.workspaceData.Placements[0].offerChecklist = joining.workspaceData.Placements[0].offerChecklist.map((item) => item.required ? { ...item, done: true } : item);
  const joined = run(joining, accepted.workspace);
  assert.equal(joined.ok, true);
  assert.equal(joined.workspace.workspaceData.Placements[0].offerChecklist.at(-1).done, false);
  assert.equal(joined.workspace.workspaceData.Placements[0].offerChecklistHistory.length, 7);
});

test('requires at least one required document before joining', () => {
  const created = run(withPlacement(draft()));
  const allOptional = structuredClone(created.workspace);
  allOptional.workspaceData.Placements[0].offerChecklist = allOptional.workspaceData.Placements[0].offerChecklist.map((item) => ({ ...item, required: false }));
  const updated = run(allOptional, created.workspace);
  assert.equal(updated.ok, true);
  const extended = run(advance(updated, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 1200000 }), updated.workspace);
  const accepted = run(advance(extended, 'Offer Accepted'), extended.workspace);
  const joining = advance(accepted, 'Joined', { joiningDate: '2026-11-26' });
  joining.workspaceData.Placements[0].offerChecklist = joining.workspaceData.Placements[0].offerChecklist.map((item) => ({ ...item, done: true }));
  assert.match(run(joining, accepted.workspace).error, /At least one required/);
});

test('validates duplicate labels, IDs, malformed flags and item bounds', () => {
  const duplicateLabels = draft({ offerChecklist: [{ label: 'Offer letter' }, { label: ' offer letter ' }] });
  assert.match(run(withPlacement(duplicateLabels)).error, /labels must be unique/);
  const duplicateIds = draft({ offerChecklist: [{ id: 'same', label: 'Offer letter' }, { id: 'same', label: 'Joining proof' }] });
  const duplicateResult = run(withPlacement(duplicateIds));
  assert.equal(duplicateResult.ok, true);
  assert.equal(new Set(duplicateResult.workspace.workspaceData.Placements[0].offerChecklist.map((item) => item.id)).size, 2);
  const malformed = draft({ offerChecklist: [{ label: 'Offer letter', required: 'yes', done: false }] });
  assert.match(run(withPlacement(malformed)).error, /flags must be boolean/);
  const tooMany = draft({ offerChecklist: Array.from({ length: 31 }, (_, index) => ({ label: 'Document ' + index })) });
  assert.match(run(withPlacement(tooMany)).error, /no more than 30/);
});

test('normalizes legacy comma-separated checklists without inventing completion', () => {
  const previous = withPlacement(draft({ offerChecklist: 'Offer letter, Joining confirmation' }));
  const next = structuredClone(previous);
  next.workspaceData.Placements[0].replacementNotes = 'Unrelated note';
  const result = run(next, previous);
  assert.equal(result.ok, true);
  const items = result.workspace.workspaceData.Placements[0].offerChecklist;
  assert.equal(items.length, 2);
  assert.ok(items.every((item) => item.id && item.done === false));
});

test('backfills a standard checklist once for legacy unjoined offers and keeps the joining gate', () => {
  const previous = withPlacement(draft({
    status: 'Offer Accepted',
    offerDate: '2026-11-01',
    offerAmount: 1200000,
    offerChecklist: undefined,
  }));
  const initialized = run(structuredClone(previous), previous);
  assert.equal(initialized.ok, true);
  const items = initialized.workspace.workspaceData.Placements[0].offerChecklist;
  assert.equal(items.length, 7);
  assert.ok(items.every((item) => item.id && item.required && !item.done));
  const joining = structuredClone(initialized.workspace);
  joining.workspaceData.Placements[0].status = 'Joined';
  joining.workspaceData.Placements[0].joiningDate = '2026-11-26';
  assert.match(run(joining, initialized.workspace).error, /Complete every required offer document/);
});

test('preserves legacy joined placements without a checklist during unrelated edits', () => {
  const legacy = draft({ status: 'Joined', offerChecklist: undefined, joiningDate: '2026-11-01' });
  const previous = withPlacement(legacy);
  const next = structuredClone(previous);
  next.workspaceData.Placements[0].replacementNotes = 'Client requested an update';
  assert.equal(run(next, previous).ok, true);
});

test('locks checklist changes and joined placement identity after joining', () => {
  const created = run(withPlacement(draft()));
  const extended = run(advance(created, 'Offer Extended', { offerDate: '2026-11-01', offerAmount: 1200000 }), created.workspace);
  const accepted = run(advance(extended, 'Offer Accepted'), extended.workspace);
  const joining = advance(accepted, 'Joined', { joiningDate: '2026-11-26' });
  joining.workspaceData.Placements[0].offerChecklist = joining.workspaceData.Placements[0].offerChecklist.map((item) => ({ ...item, done: true }));
  const joined = run(joining, accepted.workspace);
  assert.equal(joined.ok, true);
  const edited = structuredClone(joined.workspace);
  edited.workspaceData.Placements[0].fee = 99999;
  assert.match(run(edited, joined.workspace).error, /cannot be changed after joining/);
  const reopened = structuredClone(joined.workspace);
  reopened.workspaceData.Placements[0].offerChecklist[0].done = false;
  assert.match(run(reopened, joined.workspace).error, /cannot be reopened|completion is locked/);
  const deleted = structuredClone(joined.workspace);
  deleted.workspaceData.Placements = [];
  assert.match(run(deleted, joined.workspace).error, /cannot be deleted/);
});

test('preserves prior checklist audit history and ignores browser-supplied history', () => {
  const previous = withPlacement(draft({ offerChecklist: [{ id: 'doc-1', label: 'Offer letter', required: true, done: false, completedAt: '', completedBy: '' }], offerChecklistHistory: [{ id: 'event-1', action: 'document_completed', actorId: 'owner-1', at: at }] }));
  const next = structuredClone(previous);
  next.workspaceData.Placements[0].offerChecklistHistory = [{ id: 'forged', actorId: 'attacker' }];
  const result = run(next, previous);
  assert.equal(result.ok, true);
  assert.deepEqual(result.workspace.workspaceData.Placements[0].offerChecklistHistory, previous.workspaceData.Placements[0].offerChecklistHistory);
});

test('rejects invalid transitions from joined, replacement and cancelled placements', () => {
  const joined = withPlacement(draft({ status: 'Joined', joiningDate: '2026-11-01', offerChecklist: undefined }));
  const replacement = withPlacement(draft({ status: 'Replacement', joiningDate: '2026-11-01', offerChecklist: undefined }));
  const cancelled = withPlacement(draft({ status: 'Cancelled', offerChecklist: undefined }));
  const activeWorkspace = baseWorkspace();
  assert.match(run(withPlacement(draft({ status: 'Offer Extended' })), activeWorkspace).error, /must start at Offer Draft/);
  assert.match(run(withPlacement(draft({ status: 'Cancelled' })), activeWorkspace).error, /must start at Offer Draft/);
  assert.match(run(withPlacement(draft({ status: 'Offer Draft' })), joined).error, /must move|legacy placement/);
  assert.match(run(withPlacement(draft({ status: 'Offer Draft' })), replacement).error, /must move|legacy placement/);
  assert.match(run(withPlacement(draft({ status: 'Offer Draft' })), cancelled).error, /must move|legacy placement/);
});

test('rejects removal of a joined placement even when no replacement claim exists', () => {
  const previous = withPlacement(draft({ status: 'Joined', joiningDate: '2026-11-01' }));
  assert.match(run({ ...previous, workspaceData: { ...previous.workspaceData, Placements: [] } }, previous).error, /cannot be deleted/);
});

test('local and tenant Worker workspace APIs invoke offer validation before persisting workspace changes', async () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const [server, worker] = await Promise.all([
    readFile(resolve(root, 'server/index.js'), 'utf8'),
    readFile(resolve(root, 'worker-api/workspaceRoutes.js'), 'utf8'),
  ]);
  assert.match(server, /import \{ applyOfferDocumentLifecycle \} from '\.\/offerDocumentLifecycle\.js'/);
  assert.match(server, /applyOfferDocumentLifecycle\(replacementResult\.workspace, current, actor/);
  assert.match(worker, /import \{ applyOfferDocumentLifecycle \} from '\.\.\/server\/offerDocumentLifecycle\.js'/);
  assert.match(worker, /applyOfferDocumentLifecycle\(replacementResult\.workspace, current, actor/);
});
