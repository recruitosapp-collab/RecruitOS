import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const ownerA = { id: '11111111-1111-4111-8111-111111111111', email: 'owner-a@example.test', active: true, isOwner: true };
const ownerB = { id: '22222222-2222-4222-8222-222222222222', email: 'owner-b@example.test', active: true, isOwner: true };
const member = { id: '33333333-3333-4333-8333-333333333333', email: 'member@example.test', active: true, isOwner: false };
const invoiceId = '44444444-4444-4444-8444-444444444444';
const refundId = '55555555-5555-4555-8555-555555555555';
const paymentReference = '123456789';
const orderId = 'rco_123e4567-e89b-42d3-a456-426614174001';

function request(actor, body, { origin = 'https://recruitos.example', ownerAllowed = true, providerReady = true, context = {} } = {}) {
  const calls = { context: [], reads: [], writes: [], provider: [], providerLookups: [] };
  const events = context.events || [];
  const billingRegistry = {
    async prepareCashfreeRefundContext(input) {
      calls.context.push(input);
      return {
        found: true, eligible: true, invoiceId, invoiceNumber: 'INV-2026-001',
        paymentReference, providerOrderReference: orderId,
        paidAmountPaise: 11800, gstAmountPaise: 1800,
        ...context,
      };
    },
    async listRefundEvents(input) {
      calls.reads.push(input);
      return { events: events.slice(), truncated: false };
    },
    async appendRefundEvent(input) {
      calls.writes.push(input);
      const event = input.event;
      events.push({
        tenant_id: '99999999-9999-4999-8999-999999999999',
        invoice_id: invoiceId,
        payment_reference: paymentReference,
        refund_id: event.refundId,
        event_type: event.type,
        amount_paise: event.amountPaise,
        currency: 'INR',
        event_source: 'workspace_owner',
        actor_id: event.actorId,
        provider_refund_id: event.providerRefundId || null,
        provider_idempotency_key: event.providerIdempotencyKey || null,
        reason: event.reason || null,
        approval_reference: event.approvalReference || null,
      });
      return { duplicate: false, event: events.at(-1) };
    },
  };
  const provider = {
    ready: providerReady,
    mode: providerReady ? 'sandbox' : 'disabled',
    async getRefund(input) {
      calls.providerLookups.push(input);
      if (context.providerStatusError) throw new Error('provider status unavailable');
      return context.providerRefund || null;
    },
    async createRefund(input) {
      calls.provider.push(input);
      return { refundStatus: 'PENDING', providerRefundId: '987654321' };
    },
  };
  const sessions = {
    async get() { return { userId: actor.id, expiresAt: Date.parse('2030-01-01T00:00:00.000Z') }; },
    async revoke() {},
  };
  const stores = { async readStore(key) { return key === 'users' ? [ownerA, ownerB, member] : {}; } };
  const aiCredits = {
    async assertOwner({ actorId }) {
      if (!ownerAllowed || ![ownerA.id, ownerB.id].includes(actorId)) throw Object.assign(new Error('revoked'), { status: 403 });
      return { allowed: true };
    },
  };
  const req = new Request('https://recruitos.example/api/billing/invoices/' + invoiceId + '/refunds', {
    method: 'POST',
    headers: {
      Cookie: 'recruitos_session=valid',
      ...(origin ? { Origin: origin } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { req, deps: { sessions, stores, aiCredits, billingRegistry, provider }, calls, events };
}

const requestEvent = (actorId = ownerA.id) => ({
  tenant_id: '99999999-9999-4999-8999-999999999999',
  invoice_id: invoiceId,
  payment_reference: paymentReference,
  refund_id: refundId,
  event_type: 'refund_requested',
  amount_paise: 5000,
  currency: 'INR',
  event_source: 'workspace_owner',
  actor_id: actorId,
});
const approvalEvent = (actorId = ownerB.id) => ({
  ...requestEvent(),
  event_type: 'refund_approved',
  actor_id: actorId,
  approval_reference: 'finance-approval-2026-001',
});

test('refund request is owner-authorized, server-scoped and idempotent by refund UUID', async () => {
  const h = request(ownerA, { action: 'request', refundId, amountPaise: 5000, reason: 'Customer requested a partial refund' });
  const response = await handleBillingReadRoute(h.req, h.deps);
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.status, 'requested');
  assert.equal(body.refundId, refundId);
  assert.deepEqual(h.calls.context, [{ actorId: ownerA.id, invoiceId, requestedAmountPaise: 5000 }]);
  assert.equal(h.calls.writes[0].event.idempotencyKey, 'billing-refund:' + refundId + ':requested');
  assert.equal(h.calls.writes[0].event.actorId, ownerA.id);
  assert.equal(h.calls.provider.length, 0);
});

test('refund approval rejects the requester and accepts a different current Owner', async () => {
  const self = request(ownerA, { action: 'approve', refundId, approvalReference: 'finance-approval-2026-001' }, { context: { events: [requestEvent()] } });
  assert.equal((await handleBillingReadRoute(self.req, self.deps)).status, 403);
  assert.equal(self.calls.writes.length, 0);

  const independent = request(ownerB, { action: 'approve', refundId, approvalReference: 'finance-approval-2026-001' }, { context: { events: [requestEvent()] } });
  const response = await handleBillingReadRoute(independent.req, independent.deps);
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.status, 'approved');
  assert.equal(independent.calls.writes[0].event.actorId, ownerB.id);
  assert.equal(independent.calls.writes[0].event.amountPaise, 5000);
});

test('refund submission requires the independent approver and an explicitly ready sandbox', async () => {
  const events = [requestEvent(), approvalEvent()];
  const denied = request(ownerA, { action: 'submit', refundId }, { context: { events } });
  assert.equal((await handleBillingReadRoute(denied.req, denied.deps)).status, 403);
  assert.equal(denied.calls.provider.length, 0);

  const disabled = request(ownerB, { action: 'submit', refundId }, { providerReady: false, context: { events } });
  assert.equal((await handleBillingReadRoute(disabled.req, disabled.deps)).status, 503);
  assert.equal(disabled.calls.writes.length, 0);
  assert.equal(disabled.calls.provider.length, 0);
});

test('approved refund is submitted with a stable merchant ID and UUID idempotency key; webhook remains authoritative', async () => {
  const h = request(ownerB, { action: 'submit', refundId }, { context: { events: [requestEvent(), approvalEvent()] } });
  const response = await handleBillingReadRoute(h.req, h.deps);
  const body = await response.json();
  assert.equal(response.status, 202);
  assert.equal(body.awaitingWebhook, true);
  assert.equal(body.providerStatus, 'PENDING');
  assert.equal(h.calls.writes[0].event.type, 'refund_submitted');
  assert.equal(h.calls.writes[0].event.providerRefundId, 'rfr_' + refundId.replace(/-/g, ''));
  assert.equal(h.calls.writes[0].event.providerIdempotencyKey, refundId);
  assert.deepEqual(h.calls.provider[0], {
    orderId, paymentReference, amountPaise: 5000,
    refundId: 'rfr_' + refundId.replace(/-/g, ''), idempotencyKey: refundId,
  });
  assert.equal(h.events.some((event) => event.event_type === 'refund_succeeded'), false);
  assert.equal(Object.hasOwn(body, 'providerRefundId'), false);
});

test('retry after a persisted submission reuses the same provider identifiers without appending another event', async () => {
  const submitted = {
    ...requestEvent(),
    event_type: 'refund_submitted',
    actor_id: ownerB.id,
    provider_refund_id: 'rfr_' + refundId.replace(/-/g, ''),
    provider_idempotency_key: refundId,
  };
  const h = request(ownerB, { action: 'submit', refundId }, { context: { events: [requestEvent(), approvalEvent(), submitted] } });
  const response = await handleBillingReadRoute(h.req, h.deps);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).awaitingWebhook, true);
  assert.equal(h.calls.writes.length, 0);
  assert.equal(h.calls.provider[0].idempotencyKey, refundId);
  assert.equal(h.calls.providerLookups.length, 1);
});

test('existing provider refund is read before retry and never settled from the GET response', async () => {
  const submitted = {
    ...requestEvent(),
    event_type: 'refund_submitted',
    actor_id: ownerB.id,
    provider_refund_id: 'rfr_' + refundId.replace(/-/g, ''),
    provider_idempotency_key: refundId,
  };
  const h = request(ownerB, { action: 'submit', refundId }, {
    context: {
      events: [requestEvent(), approvalEvent(), submitted],
      providerRefund: { refundStatus: 'SUCCESS', providerRefundId: '987654321' },
    },
  });
  const response = await handleBillingReadRoute(h.req, h.deps);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.providerStatus, 'SUCCESS');
  assert.equal(body.statusSource, 'provider_lookup');
  assert.equal(body.awaitingWebhook, true);
  assert.equal(h.calls.providerLookups.length, 1);
  assert.equal(h.calls.provider.length, 0);
  assert.equal(h.events.some((event) => event.event_type === 'refund_succeeded'), false);
});

test('provider status lookup failure never triggers another Create Refund request', async () => {
  const submitted = {
    ...requestEvent(),
    event_type: 'refund_submitted',
    actor_id: ownerB.id,
    provider_refund_id: 'rfr_' + refundId.replace(/-/g, ''),
    provider_idempotency_key: refundId,
  };
  const h = request(ownerB, { action: 'submit', refundId }, {
    context: { events: [requestEvent(), approvalEvent(), submitted], providerStatusError: true },
  });
  const response = await handleBillingReadRoute(h.req, h.deps);
  assert.equal(response.status, 503);
  assert.equal(h.calls.providerLookups.length, 1);
  assert.equal(h.calls.provider.length, 0);
});

test('refund mutations fail closed for missing Origin, non-Owner, revoked Owner and unreconciled payment', async () => {
  const noOrigin = request(ownerA, { action: 'request', refundId, amountPaise: 5000, reason: 'Customer requested a partial refund' }, { origin: '' });
  assert.equal((await handleBillingReadRoute(noOrigin.req, noOrigin.deps)).status, 403);
  assert.equal(noOrigin.calls.context.length, 0);

  const nonOwner = request(member, { action: 'request', refundId, amountPaise: 5000, reason: 'Customer requested a partial refund' });
  assert.equal((await handleBillingReadRoute(nonOwner.req, nonOwner.deps)).status, 403);
  assert.equal(nonOwner.calls.context.length, 0);

  const revoked = request(ownerA, { action: 'request', refundId, amountPaise: 5000, reason: 'Customer requested a partial refund' }, { ownerAllowed: false });
  assert.equal((await handleBillingReadRoute(revoked.req, revoked.deps)).status, 403);
  assert.equal(revoked.calls.context.length, 0);

  const missing = request(ownerA, { action: 'request', refundId, amountPaise: 5000, reason: 'Customer requested a partial refund' }, { context: { found: false } });
  assert.equal((await handleBillingReadRoute(missing.req, missing.deps)).status, 409);
  assert.equal(missing.calls.writes.length, 0);
});

test('refund endpoint rejects client-supplied provider, tenant or payment identities', async () => {
  const h = request(ownerA, {
    action: 'request', refundId, amountPaise: 5000,
    reason: 'Customer requested a partial refund', paymentReference, tenantId: 'attacker',
  });
  const response = await handleBillingReadRoute(h.req, h.deps);
  assert.equal(response.status, 400);
  assert.equal(h.calls.context.length, 0);
  assert.equal(h.calls.writes.length, 0);
});

test('refund request amount cannot exceed the exact reconciled payment amount', async () => {
  const h = request(ownerA, { action: 'request', refundId, amountPaise: 11801, reason: 'Customer requested a partial refund' });
  const response = await handleBillingReadRoute(h.req, h.deps);
  assert.equal(response.status, 400);
  assert.equal(h.calls.writes.length, 0);
});
