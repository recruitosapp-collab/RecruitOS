import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '00000000-0000-4000-8000-000000000001';
const payoutRow = {
  payoutId: 'payout-1', payoutNumber: 'VPO-2026-1', vendorId: 'vendor-1', placementId: 'placement-1',
  candidateId: 'candidate-1', amountMinor: 100000, commissionRate: 50, legacyImported: false, currency: 'INR', dueDate: '2026-12-10',
  vendorInvoiceId: null, vendorInvoiceReference: 'INV-1', note: 'Commission', status: 'Partially Paid',
  paidAmountMinor: 30000, paidAt: null, createdAt: '2026-11-26T10:00:00.000Z',
  createdBy: 'owner-1', createdByName: 'Owner', updatedAt: '2026-11-26T11:00:00.000Z',
  updatedBy: 'owner-1', updatedByName: 'Owner', version: 2, legacyPaid: false, snapshot: { id: 'payout-1' },
};

function repository(capture) {
  return createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async (url, init) => {
      capture.url = String(url);
      capture.body = JSON.parse(init.body);
      return new Response(JSON.stringify({ saved: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
}

test('Worker tenant store sends payout, payment and event rows to the atomic placement RPC', async () => {
  const capture = {};
  const stores = repository(capture);
  const result = await stores.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: { workspaceData: { Vendors: [] } }, auditEvents: [],
    submissions: [], pipelineEvents: [], interviews: [], interviewEvents: [], placementRows: [],
    offerDocumentRows: [], offerDocumentEvents: [], guaranteeRows: [], guaranteeEvents: [],
    deletedPlacementIds: [], incentiveRows: [], incentiveEvents: [],
    vendorPayoutRows: [payoutRow],
    vendorPayoutEvents: [{
      eventId: 'event-1', payoutId: 'payout-1', vendorId: 'vendor-1', action: 'payment_recorded',
      fromStatus: 'Approved', toStatus: 'Partially Paid', actorId: 'owner-1', actorName: 'Owner',
      occurredAt: '2026-11-26T11:00:00.000Z', note: 'Part payment', paymentId: 'payment-1',
    }],
    vendorPayoutPayments: [{
      paymentId: 'payment-1', payoutId: 'payout-1', vendorId: 'vendor-1', amountMinor: 30000,
      paidDate: '2026-11-26', currency: 'INR', method: 'UPI', transactionReference: 'TXN-1',
      note: '', actorId: 'owner-1', actorName: 'Owner', recordedAt: '2026-11-26T11:00:00.000Z',
    }],
  });
  assert.equal(result.saved, true);
  assert.match(capture.url, /rpc\/recruitos_record_placement_workflow$/);
  assert.equal(capture.body.p_vendor_payouts[0].vendor_record_id, 'vendor-1');
  assert.equal(capture.body.p_vendor_payouts[0].commission_rate, 50);
  assert.equal(capture.body.p_vendor_payouts[0].legacy_imported, false);
  assert.equal(capture.body.p_vendor_payout_events[0].payment_id, 'payment-1');
  assert.equal(capture.body.p_vendor_payout_payments[0].currency, 'INR');
});

test('Worker tenant store rejects payout events without a changed payout projection', async () => {
  const capture = {};
  const stores = repository(capture);
  await assert.rejects(() => stores.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: {}, auditEvents: [], submissions: [], pipelineEvents: [],
    interviews: [], interviewEvents: [], placementRows: [], offerDocumentRows: [], offerDocumentEvents: [],
    guaranteeRows: [], guaranteeEvents: [], deletedPlacementIds: [], incentiveRows: [], incentiveEvents: [],
    vendorPayoutRows: [], vendorPayoutEvents: [{ eventId: 'orphan' }], vendorPayoutPayments: [],
  }), /vendor payout event payload is incomplete/i);
  assert.equal(capture.url, undefined);
});
