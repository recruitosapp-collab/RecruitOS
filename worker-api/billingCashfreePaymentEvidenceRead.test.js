import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const owner = { id: '11111111-1111-4111-8111-111111111111', active: true, isOwner: true };
const member = { id: '22222222-2222-4222-8222-222222222222', active: true, isOwner: false };

function request(path = '/api/billing/cashfree-payment-reconciliation', method = 'GET', withSession = true) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: withSession ? { cookie: 'recruitos_session=session' } : {},
  });
}

const safeEvent = {
  invoiceNumber: null,
  billingInterval: 'monthly',
  subtotalPaise: 149900,
  gstAmountPaise: 27000,
  expectedAmountPaise: 176900,
  amountPaise: 176900,
  currency: 'INR',
  receivedAt: '2026-12-01T10:01:00.000Z',
  outcome: 'unregistered',
  reason: 'payment_registry_missing',
};

function harness({
  actor = owner,
  ownerAssertion = async () => ({ allowed: true }),
  evidence = { events: [{ ...safeEvent,
    tenantId: 'private-tenant',
    orderId: 'private-order',
    paymentId: 'private-payment',
    providerOrderReference: 'private-provider-order',
    payloadSha256: 'private-payload-hash',
  }], truncated: false },
} = {}) {
  const calls = { ownerAssertions: [], evidenceReads: [] };
  return {
    calls,
    sessions: {
      async get() { return { userId: actor.id, expiresAt: Date.parse('2030-01-01T00:00:00.000Z') }; },
      async revoke() {},
    },
    stores: {
      async readStore(key) { return key === 'users' ? [owner, member] : {}; },
    },
    aiCredits: {
      async assertOwner({ actorId }) {
        calls.ownerAssertions.push(actorId);
        return ownerAssertion({ actorId });
      },
    },
    billingRegistry: {
      async listCashfreePaymentEvidence(input) {
        calls.evidenceReads.push(input);
        return evidence;
      },
    },
  };
}

test('Cashfree payment evidence is current-Owner-authorized, bounded and redacts provider/tenant references', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/cashfree-payment-reconciliation?limit=25'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.events.length, 1);
  assert.deepEqual(h.calls.ownerAssertions, [owner.id]);
  assert.deepEqual(h.calls.evidenceReads, [{ actorId: owner.id, limit: 25 }]);
  assert.deepEqual(Object.keys(body.events[0]).sort(), [
    'amountPaise', 'attentionRequired', 'billingInterval', 'currency', 'expectedAmountPaise', 'gstAmountPaise',
    'invoiceNumber', 'outcome', 'reason', 'receivedAt', 'subtotalPaise',
  ].sort());
  assert.equal(body.events[0].attentionRequired, true);
  for (const privateValue of ['private-order', 'private-payment', 'private-provider-order', 'private-payload-hash', 'private-tenant']) {
    assert.equal(JSON.stringify(body).includes(privateValue), false);
  }
});

test('payment registry conflicts are surfaced without exposing provider references', async () => {
  const response = await handleBillingReadRoute(request(), harness({
    evidence: { events: [{ ...safeEvent, invoiceNumber: 'INV-2026-004', outcome: 'conflict', reason: 'payment_registry_conflict' }], truncated: true },
  }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.events[0].outcome, 'conflict');
  assert.equal(body.events[0].invoiceNumber, 'INV-2026-004');
  assert.equal(body.truncated, true);
});


test('payment amount mismatch is surfaced with the stored expected amount instead of failing the whole read', async () => {
  const response = await handleBillingReadRoute(request(), harness({
    evidence: { events: [{
      ...safeEvent,
      amountPaise: 175000,
      outcome: 'conflict',
      reason: 'payment_amount_mismatch',
    }], truncated: false },
  }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.events[0].amountPaise, 175000);
  assert.equal(body.events[0].expectedAmountPaise, 176900);
  assert.equal(body.events[0].outcome, 'conflict');
});

test('non-Owner and revoked Owner cannot read Cashfree payment evidence', async () => {
  const memberHarness = harness({ actor: member });
  const memberResponse = await handleBillingReadRoute(request(), memberHarness);
  assert.equal(memberResponse.status, 403);
  assert.equal(memberHarness.calls.evidenceReads.length, 0);

  const revokedHarness = harness({
    ownerAssertion: async () => { throw Object.assign(new Error('revoked'), { status: 403 }); },
  });
  const revokedResponse = await handleBillingReadRoute(request(), revokedHarness);
  assert.equal(revokedResponse.status, 403);
  assert.equal(revokedHarness.calls.evidenceReads.length, 0);
});

test('payment evidence route rejects missing sessions, duplicate/unknown query parameters and invalid limits', async () => {
  const missing = await handleBillingReadRoute(request('/api/billing/cashfree-payment-reconciliation', 'GET', false), harness());
  assert.equal(missing.status, 401);

  for (const path of [
    '/api/billing/cashfree-payment-reconciliation?limit=10&limit=20',
    '/api/billing/cashfree-payment-reconciliation?tenant_id=other',
    '/api/billing/cashfree-payment-reconciliation?limit=101',
    '/api/billing/cashfree-payment-reconciliation?limit=0',
  ]) {
    const h = harness();
    const response = await handleBillingReadRoute(request(path), h);
    assert.equal(response.status, 400, path);
    assert.equal(h.calls.evidenceReads.length, 0);
  }
});

test('payment evidence route rejects unsupported methods and malformed projections', async () => {
  const method = await handleBillingReadRoute(request('/api/billing/cashfree-payment-reconciliation', 'POST'), harness());
  assert.equal(method.status, 405);

  const invalid = harness({ evidence: { events: [{ ...safeEvent, outcome: 'settled' }], truncated: false } });
  const response = await handleBillingReadRoute(request(), invalid);
  assert.equal(response.status, 503);
});
