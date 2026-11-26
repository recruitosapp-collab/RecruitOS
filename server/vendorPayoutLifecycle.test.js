import test from 'node:test';
import assert from 'node:assert/strict';
import { applyVendorPayoutLifecycle } from './vendorPayoutLifecycle.js';

const actor = { id: 'owner-1', name: 'Agency Owner', isOwner: true };
const member = { id: 'member-1', name: 'Finance Member', isOwner: false };
const base = () => ({
  workspaceData: {
    Placements: [{ id: 'placement-1', status: 'Joined', vendorId: 'vendor-1', candidateId: 'candidate-1', candidate: 'Candidate One', client: 'Client One', role: 'Engineer', fee: 10000, currency: 'INR' }],
    Vendors: [{ id: 'vendor-1', name: 'Vendor One', status: 'Active', commissionRate: 50, payouts: [] }],
  },
});
const ids = (() => { let n = 0; return () => `server-id-${++n}`; })();
const apply = (workspace, previous = base(), actorValue = actor, extra = {}) => applyVendorPayoutLifecycle(workspace, previous, actorValue, { at: '2026-11-26T10:00:00.000Z', idFactory: ids, ...extra });
const newPayout = (overrides = {}) => ({ id: 'browser-id', placementId: 'placement-1', amount: 1000, dueDate: '2026-12-10', vendorInvoice: 'INV-100', note: 'Approved sourcing commission', status: 'Draft', ...overrides });
const created = () => apply({ ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [newPayout()] }] } });

test('creates a payout with server ID, number, attribution and creation history', () => {
  const result = created();
  assert.equal(result.ok, true);
  const payout = result.workspace.workspaceData.Vendors[0].payouts[0];
  assert.notEqual(payout.id, 'browser-id');
  assert.match(payout.payoutNumber, /^VPO-2026-/);
  assert.equal(payout.vendorId, 'vendor-1');
  assert.equal(payout.status, 'Draft');
  assert.equal(payout.createdBy, actor.id);
  assert.equal(result.events[0].action, 'created');
});

test('rejects payout above the vendor commission cap', () => {
  const result = apply({ ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [newPayout({ amount: 5000.01 })] }] } });
  assert.equal(result.ok, false);
  assert.match(result.error, /commission/);
});

test('requires a joined placement attributed to the same vendor', () => {
  const workspace = base();
  workspace.workspaceData.Placements[0].vendorId = 'other-vendor';
  const result = apply({ ...workspace, workspaceData: { ...workspace.workspaceData, Vendors: [{ ...workspace.workspaceData.Vendors[0], payouts: [newPayout()] }] } });
  assert.equal(result.ok, false);
});

test('requires an active vendor and an explicit commission rate', () => {
  const workspace = base();
  workspace.workspaceData.Vendors[0].status = 'Suspended';
  const result = apply({ ...workspace, workspaceData: { ...workspace.workspaceData, Vendors: [{ ...workspace.workspaceData.Vendors[0], payouts: [newPayout()] }] } });
  assert.equal(result.ok, false);
});

test('requires a linked vendor invoice or a manual invoice reference', () => {
  const result = apply({ ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [newPayout({ vendorInvoice: '' })] }] } });
  assert.equal(result.ok, false);
});

test('requires owner approval after an approval request', () => {
  const first = created();
  const vendor = first.workspace.workspaceData.Vendors[0];
  const payout = vendor.payouts[0];
  const request = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...vendor, payouts: [{ ...payout, status: 'Pending Approval' }] }] } };
  const pending = apply(request, first.workspace, member);
  assert.equal(pending.ok, true);
  const pendingVendor = pending.workspace.workspaceData.Vendors[0];
  const approve = { ...pending.workspace, workspaceData: { ...pending.workspace.workspaceData, Vendors: [{ ...pendingVendor, payouts: [{ ...pendingVendor.payouts[0], status: 'Approved' }] }] } };
  assert.equal(apply(approve, pending.workspace, member).ok, false);
});

test('allows a vendor-module editor to request approval and stamps the actor', () => {
  const first = created();
  const vendor = first.workspace.workspaceData.Vendors[0];
  const payout = vendor.payouts[0];
  const workspace = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...vendor, payouts: [{ ...payout, status: 'Pending Approval' }] }] } };
  const result = apply(workspace, first.workspace, member);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].updatedBy, member.id);
});

test('requires approval before payment and owner-only payment capture', () => {
  const first = created();
  const payout = first.workspace.workspaceData.Vendors[0].payouts[0];
  const approved = { ...payout, status: 'Approved' };
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [approved] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...approved, payments: [{ id: 'browser-payment', amount: 300, paidDate: '2026-11-25', method: 'UPI', transactionReference: 'TXN-1' }] }] }] } };
  assert.equal(apply(input, previous, member).ok, false);
});

test('records a partial payment and derives Partially Paid', () => {
  const first = created();
  const payout = first.workspace.workspaceData.Vendors[0].payouts[0];
  const approved = { ...payout, status: 'Approved' };
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [approved] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...approved, payments: [{ id: 'browser-payment', amount: 300, paidDate: '2026-11-25', method: 'UPI', transactionReference: 'TXN-1' }] }] }] } };
  const result = apply(input, previous, actor);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].status, 'Partially Paid');
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].paidAmount, 300);
});

test('records the final payment and derives Paid only when the balance is zero', () => {
  const first = created();
  const payout = first.workspace.workspaceData.Vendors[0].payouts[0];
  const approved = { ...payout, status: 'Approved' };
  const partial = { ...approved, status: 'Partially Paid', payments: [{ id: 'payment-1', amount: 300, paidDate: '2026-11-25', method: 'UPI', transactionReference: 'TXN-1', actorId: actor.id, actorName: actor.name, recordedAt: '2026-11-25T10:00:00.000Z' }] };
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [partial] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...partial, payments: [...partial.payments, { id: 'browser-payment-2', amount: 700, paidDate: '2026-11-26', method: 'NEFT', transactionReference: 'TXN-2' }] }] }] } };
  const result = apply(input, previous, actor);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].status, 'Paid');
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].paidAmount, 1000);
});

test('rejects overpayment', () => {
  const first = created();
  const payout = first.workspace.workspaceData.Vendors[0].payouts[0];
  const approved = { ...payout, status: 'Approved' };
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [approved] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...approved, payments: [{ id: 'browser-payment', amount: 1000.01, paidDate: '2026-11-25', method: 'UPI', transactionReference: 'TXN-1' }] }] }] };
  assert.equal(apply(input, previous, actor).ok, false);
});

test('rejects duplicate transaction references case-insensitively', () => {
  const first = created();
  const payout = first.workspace.workspaceData.Vendors[0].payouts[0];
  const other = { ...payout, id: 'payout-2', payoutNumber: 'VPO-OTHER', amount: 200, payments: [{ id: 'payment-old', amount: 10, paidDate: '2026-11-25', method: 'UPI', transactionReference: 'txn-duplicate' }] };
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [{ ...payout, status: 'Approved' }, other] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...payout, status: 'Approved', payments: [{ id: 'browser-payment', amount: 10, paidDate: '2026-11-25', method: 'UPI', transactionReference: 'TXN-DUPLICATE' }] }, other] }] } };
  assert.equal(apply(input, previous, actor).ok, false);
});

test('rejects client-authored Paid status without payment evidence', () => {
  const first = created();
  const payout = first.workspace.workspaceData.Vendors[0].payouts[0];
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [payout] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...payout, status: 'Paid' }] }] } };
  assert.equal(apply(input, previous, actor).ok, false);
});

test('rejects payout deletion and immutable commercial term changes', () => {
  const first = created();
  const vendor = first.workspace.workspaceData.Vendors[0];
  const payout = vendor.payouts[0];
  const deleted = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...vendor, payouts: [] }] } };
  assert.equal(apply(deleted, first.workspace).ok, false);
  const changed = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...vendor, payouts: [{ ...payout, amount: 900 }] }] } };
  assert.equal(apply(changed, first.workspace).ok, false);
});

test('preserves legacy fully-paid payouts without inventing bank references', () => {
  const legacy = { id: 'legacy', payoutNumber: 'OLD-1', placementId: 'placement-1', amount: 100, dueDate: '2026-01-01', vendorInvoice: 'OLD-INV', note: 'legacy', status: 'Paid', paidAt: '2026-01-05T00:00:00.000Z', history: [] };
  const previous = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [legacy] }] } };
  const input = structuredClone(previous);
  const result = apply(input, previous);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].paidAt, legacy.paidAt);
  assert.deepEqual(result.payments, []);
});

test('allows owner cancellation only before any payment', () => {
  const first = created();
  const vendor = first.workspace.workspaceData.Vendors[0];
  const payout = vendor.payouts[0];
  const input = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...vendor, payouts: [{ ...payout, status: 'Cancelled' }] }] } };
  const result = apply(input, first.workspace, actor);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts[0].status, 'Cancelled');
});

test('rejects future-dated vendor payments', () => {
  const first = created();
  const payout = { ...first.workspace.workspaceData.Vendors[0].payouts[0], status: 'Approved' };
  const previous = { ...first.workspace, workspaceData: { ...first.workspace.workspaceData, Vendors: [{ ...first.workspace.workspaceData.Vendors[0], payouts: [payout] }] } };
  const input = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...payout, payments: [{ id: 'future', amount: 100, paidDate: '2026-11-27', method: 'UPI', transactionReference: 'TXN-FUTURE' }] }] }] };
  assert.equal(apply(input, previous, actor).ok, false);
});

test('rejects vendor invoice documents linked to another vendor', () => {
  const workspace = base();
  const input = { ...workspace, workspaceData: { ...workspace.workspaceData, Vendors: [{ ...workspace.workspaceData.Vendors[0], payouts: [newPayout({ vendorInvoiceId: 'invoice-1', vendorInvoice: 'INV-1' })] }] } };
  const documents = [{ id: 'invoice-1', type: 'Invoice', relatedRecordType: 'Vendors', vendorId: 'other-vendor', amount: 1000, currency: 'INR' }];
  assert.equal(apply(input, workspace, actor, { documents }).ok, false);
});

test('commission terms can only be created or changed by the agency owner', () => {
  const workspace = base();
  workspace.workspaceData.Vendors[0].commissionRate = 60;
  const result = apply(workspace, base(), member);
  assert.equal(result.ok, false);
  assert.match(result.error, /agency owner/);
});

test('rejects a legacy partial payout when its payment evidence is missing', () => {
  const legacy = { id: 'legacy-partial', payoutNumber: 'OLD-PARTIAL', placementId: 'placement-1', amount: 1000, dueDate: '2026-12-01', vendorInvoice: 'INV-OLD', note: 'legacy', status: 'Partially Paid', paidAmount: 200, history: [] };
  const previous = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [legacy] }] } };
  const input = structuredClone(previous);
  input.workspaceData.Vendors[0].payouts[0].payments = [{ id: 'new-payment', amount: 100, paidDate: '2026-11-26', method: 'UPI', transactionReference: 'TXN-NEW' }];
  assert.equal(apply(input, previous, actor).ok, false);
});

test('uses the agency-local calendar date for due-date validation', () => {
  const workspace = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [newPayout({ dueDate: '2026-11-26' })] }] } };
  const result = apply(workspace, base(), actor, { today: '2026-11-27' });
  assert.equal(result.ok, false);
  assert.match(result.error, /past/);
});

test('enforces the combined commission cap across multiple new payouts in one save', () => {
  const workspace = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{
    ...base().workspaceData.Vendors[0],
    payouts: [newPayout({ id: 'browser-one', amount: 3000 }), newPayout({ id: 'browser-two', amount: 2000.01 })],
  }] } };
  const result = apply(workspace, base(), actor);
  assert.equal(result.ok, false);
  assert.match(result.error, /remaining commission/);
});

test('allows multiple new payouts when their combined value stays within the commission cap', () => {
  const workspace = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{
    ...base().workspaceData.Vendors[0],
    payouts: [newPayout({ id: 'browser-one', amount: 3000 }), newPayout({ id: 'browser-two', amount: 2000 })],
  }] } };
  const result = apply(workspace, base(), actor);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.workspaceData.Vendors[0].payouts.length, 2);
});


test('snapshots private vendor invoice evidence and rejects forged snapshot changes', () => {
  const invoice = { id: 'invoice-private-1', title: 'Vendor bill', type: 'Invoice', relatedRecordType: 'Vendors', relatedRecordId: 'vendor-1', vendorId: 'vendor-1', amount: 1200, currency: 'INR', privateFile: true, privateFileKey: 'private-invoice-1', mimeType: 'application/pdf' };
  const workspace = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [newPayout({ vendorInvoiceId: invoice.id })] }] } };
  const result = apply(workspace, base(), actor, { documents: [invoice] });
  assert.equal(result.ok, true);
  const payout = result.workspace.workspaceData.Vendors[0].payouts[0];
  assert.deepEqual(payout.vendorInvoiceDocumentSnapshot, invoice);
  assert.equal(Object.hasOwn(payout.vendorInvoiceDocumentSnapshot, 'fileData'), false);
  const forged = { ...result.workspace, workspaceData: { ...result.workspace.workspaceData, Vendors: [{ ...result.workspace.workspaceData.Vendors[0], payouts: [{ ...payout, vendorInvoiceDocumentSnapshot: { ...invoice, amount: 900 } }] }] } };
  assert.equal(apply(forged, result.workspace, actor, { documents: [invoice] }).ok, false);
});

test('refuses a payout linked to a vendor invoice that is not in private storage', () => {
  const invoice = { id: 'invoice-inline-1', title: 'Legacy bill', type: 'Invoice', relatedRecordType: 'Vendors', relatedRecordId: 'vendor-1', vendorId: 'vendor-1', amount: 1200, currency: 'INR' };
  const workspace = { ...base(), workspaceData: { ...base().workspaceData, Vendors: [{ ...base().workspaceData.Vendors[0], payouts: [newPayout({ vendorInvoiceId: invoice.id })] }] } };
  const result = apply(workspace, base(), actor, { documents: [invoice] });
  assert.equal(result.ok, false);
  assert.match(result.error, /private document storage/);
});

test('backfills a missing legacy payout invoice snapshot on its next audited transition', () => {
  const invoice = { id: 'invoice-legacy-1', title: 'Legacy bill', type: 'Invoice', relatedRecordType: 'Vendors', relatedRecordId: 'vendor-1', vendorId: 'vendor-1', amount: 1200, currency: 'INR', privateFile: true, privateFileKey: 'legacy-private-key' };
  const original = created();
  const oldPayout = { ...original.workspace.workspaceData.Vendors[0].payouts[0], vendorInvoiceId: invoice.id };
  const previous = { ...original.workspace, workspaceData: { ...original.workspace.workspaceData, Vendors: [{ ...original.workspace.workspaceData.Vendors[0], payouts: [oldPayout] }] } };
  const incoming = { ...previous, workspaceData: { ...previous.workspaceData, Vendors: [{ ...previous.workspaceData.Vendors[0], payouts: [{ ...oldPayout, status: 'Pending Approval' }] }] } };
  const result = apply(incoming, previous, member, { documents: [invoice] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.workspace.workspaceData.Vendors[0].payouts[0].vendorInvoiceDocumentSnapshot, invoice);
});
