import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const tenantOwner = { id: '11111111-1111-4111-8111-111111111111', active: true, isOwner: true };
const invoiceId = '44444444-4444-4444-8444-444444444444';
const refundId = '55555555-5555-4555-8555-555555555555';
const now = Date.now();

function baseDependencies({ provider = { ready: false, mode: 'disabled' }, billingRegistry = {} } = {}) {
  return {
    sessions: { get: async () => ({ userId: tenantOwner.id, expiresAt: now + 60_000 }) },
    stores: {
      readStore: async (name) => name === 'users' ? [tenantOwner] : {},
    },
    aiCredits: {
      assertOwner: async () => ({ allowed: true }),
      reconcileSubscriptionExpiry: async () => ({}),
      readBillingProjection: async () => ({ subscription: null, plan: null, entitlements: {} }),
      readPublishedPlanCatalogue: async () => ({ publicPlans: [], draft: true, version: 1 }),
    },
    billingRegistry,
    provider,
    now: () => now,
  };
}

test('invoice detail does not require list capability and exposes no actor or approval references', async () => {
  const billingRegistry = {
    getInvoice: async () => ({
      id: invoiceId,
      invoice_number: 'INV-2026-001',
      plan_code: 'starter',
      plan_version: 1,
      currency: 'INR',
      subtotal_paise: 10_000,
      gst_amount_paise: 1_800,
      total_amount_paise: 11_800,
      invoice_snapshot: {},
    }),
    listInvoicePayments: async () => ({ payments: [], truncated: false }),
    listInvoiceRefundEvents: async () => ({
      events: [{
        refund_id: refundId,
        event_type: 'refund_requested',
        event_source: 'workspace_owner',
        actor_id: tenantOwner.id,
        approval_reference: 'finance-case-private',
        amount_paise: 1_000,
        currency: 'INR',
        reason: 'Duplicate payment',
        created_at: '2026-12-01T10:00:00.000Z',
      }],
      truncated: false,
    }),
  };
  const request = new Request('https://recruitos.example/api/billing/invoices/' + invoiceId, {
    headers: { cookie: 'recruitos_session=test-session' },
  });
  const response = await handleBillingReadRoute(request, baseDependencies({ billingRegistry }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.refunds[0].refundId, refundId);
  assert.equal(body.refunds[0].eventType, 'refund_requested');
  assert.equal('actorId' in body.refunds[0], false);
  assert.equal('approvalReference' in body.refunds[0], false);
});

test('refund workflow and sandbox submission readiness are reported separately', async () => {
  const billingRegistry = {
    prepareCashfreeRefundContext: async () => ({}),
    listRefundEvents: async () => ({ events: [], truncated: false }),
    appendRefundEvent: async () => ({}),
  };
  const request = new Request('https://recruitos.example/api/billing/subscription', {
    headers: { cookie: 'recruitos_session=test-session' },
  });
  const response = await handleBillingReadRoute(request, baseDependencies({ billingRegistry }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.refundWorkflowAvailable, true);
  assert.equal(body.refundSubmissionAvailable, false);
});
