import test from 'node:test';
import assert from 'node:assert/strict';
import { toVendorPayoutPersistenceRows } from './vendorPayoutPersistence.js';

const payout = {
  id: 'payout-1', payoutNumber: 'VPO-2026-123', vendorId: 'vendor-1', placementId: 'placement-1',
  candidateId: 'candidate-1', amount: 1000, commissionRate: 50, legacyImported: false, currency: 'INR', dueDate: '2026-12-10',
  vendorInvoice: 'INV-1', note: 'Commission', status: 'Partially Paid', paidAmount: 300,
  createdAt: '2026-11-26T10:00:00.000Z', createdBy: 'owner-1', createdByName: 'Owner',
  updatedAt: '2026-11-26T11:00:00.000Z', updatedBy: 'owner-1', updatedByName: 'Owner',
  paidAt: '', version: 2, payments: [{ id: 'payment-1', amount: 300, paidDate: '2026-11-26', method: 'UPI', transactionReference: 'TXN-1', actorId: 'owner-1', actorName: 'Owner', recordedAt: '2026-11-26T11:00:00.000Z' }],
};
test('maps payout amounts to minor units and preserves the snapshot', () => {
  const result = toVendorPayoutPersistenceRows({
    changedPayouts: [{ vendorId: 'vendor-1', payout }],
    events: [{ id: 'event-1', payoutId: 'payout-1', vendorId: 'vendor-1', action: 'payment_recorded', fromStatus: 'Approved', toStatus: 'Partially Paid', actorId: 'owner-1', actorName: 'Owner', at: '2026-11-26T11:00:00.000Z', note: 'Part payment', paymentId: 'payment-1' }],
    payments: [{ vendorId: 'vendor-1', payoutId: 'payout-1', payment: payout.payments[0] }],
  });
  assert.equal(result.payoutRows[0].amountMinor, 100000);
  assert.equal(result.payoutRows[0].paidAmountMinor, 30000);
  assert.equal(result.payoutRows[0].commissionRate, 50);
  assert.equal(result.payoutRows[0].legacyImported, false);
  assert.equal(result.paymentRows[0].amountMinor, 30000);
  assert.equal(result.paymentRows[0].payoutId, 'payout-1');
});
test('rejects a payment event without a changed payout projection', () => {
  assert.throws(() => toVendorPayoutPersistenceRows({
    changedPayouts: [], events: [{ id: 'event-1' }], payments: [],
  }));
});
test('rejects malformed currency, timestamps and non-canonical money', () => {
  assert.throws(() => toVendorPayoutPersistenceRows({
    changedPayouts: [{ vendorId: 'vendor-1', payout: { ...payout, amount: 1.001 } }],
    events: [], payments: [],
  }));
});

test('rejects commission snapshots with more precision than the database ledger', () => {
  assert.throws(() => toVendorPayoutPersistenceRows({
    changedPayouts: [{ vendorId: 'vendor-1', payout: { ...payout, commissionRate: 50.00001 } }],
    events: [{ id: 'event-2', payoutId: 'payout-1', vendorId: 'vendor-1', action: 'status_changed', fromStatus: 'Approved', toStatus: 'Partially Paid', actorId: 'owner-1', actorName: 'Owner', at: '2026-11-26T11:00:00.000Z' }],
    payments: [{ vendorId: 'vendor-1', payoutId: 'payout-1', payment: payout.payments[0] }],
  }));
});

test('requires an event for every changed payout and reconciled payment rows', () => {
  assert.throws(() => toVendorPayoutPersistenceRows({
    changedPayouts: [{ vendorId: 'vendor-1', payout: { ...payout, status: 'Approved', paidAmount: 0, payments: [], paidAt: '' } }],
    events: [], payments: [],
  }));
});
