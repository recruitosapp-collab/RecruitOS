import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const owner = { id: '11111111-1111-4111-8111-111111111111', active: true, isOwner: true };
const member = { id: '22222222-2222-4222-8222-222222222222', active: true, isOwner: false };

function request(path = '/api/billing/refund-reconciliation', method = 'GET', withSession = true) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: withSession ? { cookie: 'recruitos_session=session' } : {},
  });
}

function harness({ actor = owner, ownerAssertion = async () => ({ allowed: true }), evidence = {
  events: [{
    invoiceNumber: 'INV-2026-001',
    providerStatus: 'PENDING',
    outcome: 'pending',
    amountPaise: 11800,
    currency: 'INR',
    eventTime: '2026-12-01T10:00:00.000Z',
    receivedAt: '2026-12-01T10:01:00.000Z',
    tenantId: 'private-tenant',
    providerOrderReference: 'private-order',
    cfPaymentId: 'private-payment',
    merchantRefundId: 'private-merchant-refund',
    providerRefundId: 'private-provider-refund',
    payloadSha256: 'private-payload-hash',
  }],
  truncated: false,
} } = {}) {
  const calls = { ownerAssertions: [], evidenceReads: [] };
  return {
    calls,
    sessions: {
      async get() { return { userId: actor.id, expiresAt: Date.parse('2030-01-01T00:00:00.000Z') }; },
      async revoke() {},
    },
    stores: {
      async readStore(key) {
        if (key === 'users') return [owner, member];
        return {};
      },
    },
    aiCredits: {
      async assertOwner({ actorId }) {
        calls.ownerAssertions.push(actorId);
        return ownerAssertion({ actorId });
      },
    },
    billingRegistry: {
      async listCashfreeRefundProviderEvidence(input) {
        calls.evidenceReads.push(input);
        return evidence;
      },
    },
  };
}

test('refund evidence read is current-Owner-authorized, bounded and redacts provider/tenant references', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/refund-reconciliation?limit=25'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.events.length, 1);
  assert.deepEqual(h.calls.ownerAssertions, [owner.id]);
  assert.deepEqual(h.calls.evidenceReads, [{ actorId: owner.id, limit: 25 }]);
  assert.deepEqual(Object.keys(body.events[0]).sort(), [
    'amountPaise', 'attentionRequired', 'currency', 'eventTime', 'invoiceNumber',
    'outcome', 'providerStatus', 'receivedAt',
  ].sort());
  assert.equal(body.events[0].attentionRequired, false);
  assert.equal(JSON.stringify(body).includes('private-order'), false);
  assert.equal(JSON.stringify(body).includes('private-payment'), false);
  assert.equal(JSON.stringify(body).includes('private-provider-refund'), false);
  assert.equal(JSON.stringify(body).includes('private-payload-hash'), false);
});

test('refund evidence conflict is surfaced as attention-required without exposing references', async () => {
  const evidence = {
    events: [{
      invoiceNumber: 'INV-2026-002',
      providerStatus: 'SUCCESS',
      outcome: 'conflict',
      amountPaise: 5000,
      currency: 'INR',
      eventTime: '2026-12-01T10:00:00.000Z',
      receivedAt: '2026-12-01T10:02:00.000Z',
    }],
    truncated: true,
  };
  const response = await handleBillingReadRoute(request(), harness({ evidence }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.events[0].attentionRequired, true);
  assert.equal(body.truncated, true);
});

test('non-Owner and revoked Owner cannot read provider evidence', async () => {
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

test('refund evidence route rejects missing sessions, duplicate/unknown query parameters and invalid limits', async () => {
  const missing = await handleBillingReadRoute(request('/api/billing/refund-reconciliation', 'GET', false), harness());
  assert.equal(missing.status, 401);

  for (const path of [
    '/api/billing/refund-reconciliation?limit=10&limit=20',
    '/api/billing/refund-reconciliation?tenant_id=other',
    '/api/billing/refund-reconciliation?limit=101',
    '/api/billing/refund-reconciliation?limit=0',
  ]) {
    const h = harness();
    const response = await handleBillingReadRoute(request(path), h);
    assert.equal(response.status, 400, path);
    assert.equal(h.calls.evidenceReads.length, 0);
  }
});

test('refund evidence route rejects unsupported methods and fails closed on invalid projections', async () => {
  const method = await handleBillingReadRoute(request('/api/billing/refund-reconciliation', 'POST'), harness());
  assert.equal(method.status, 405);

  const invalid = harness({ evidence: { events: [{
    invoiceNumber: 'INV-2026-003', providerStatus: 'SUCCESS', outcome: 'settled',
    amountPaise: 1000, currency: 'INR',
    eventTime: '2026-12-01T10:00:00Z', receivedAt: '2026-12-01T10:01:00Z',
  }], truncated: false } });
  const response = await handleBillingReadRoute(request(), invalid);
  assert.equal(response.status, 503);
});
