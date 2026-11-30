import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test', active: true, isOwner: true };
const member = { id: '22222222-2222-4222-8222-222222222222', email: 'member@example.test', active: true, isOwner: false };
const ledger = [
  { id: '33333333-3333-4333-8333-333333333333', type: 'included_grant', bucket: 'included', creditsDelta: 50, month: '2026-11', idempotencyKey: 'grant:2026-11', createdAt: '2026-11-01T00:00:00Z', expiresAt: '2026-12-01T00:00:00Z' },
  { id: '44444444-4444-4444-8444-444444444444', type: 'usage', bucket: 'included', creditsDelta: -3, month: '2026-11', task: 'cv', idempotencyKey: 'usage:1', createdAt: '2026-11-29T00:00:00Z' },
];
function harness({ actor = member, failLedger = false, session: sessionOverride, settings: settingsOverride, subscriptionMutation, ownerAssertion = async () => ({ allowed: true }), omitOwnerAssertion = false } = {}) {
  const writes = [];
  const calls = { storeReads: 0, sessionReads: 0, settingsReads: 0, ledgerReads: 0, ownerAssertions: [] };
  const stores = {
    async readStore(key) {
      calls.storeReads += 1;
      if (key === 'users') return [owner, member];
      if (key === 'settings') { calls.settingsReads += 1; return settingsOverride ?? { billing: { planId: 'growth', enforcementEnabled: true, invoices: [{ id: 'INV-1' }] } }; }
      if (key === 'workspace') return { requirements: [{ status: 'Open' }, { status: 'Closed' }], candidates: [{ id: 'c1' }] };
      return {};
    },
    async writeStore(...args) { writes.push(args); },
    async updateSubscriptionWithAudit(...args) {
      calls.subscriptionMutations ||= [];
      calls.subscriptionMutations.push(args);
      if (typeof subscriptionMutation === 'function') return subscriptionMutation(...args);
      throw new Error('Unexpected subscription mutation in this test.');
    },
  };
  const sessions = { async get() { calls.sessionReads += 1; return sessionOverride === undefined ? { userId: actor.id, expiresAt: Date.parse('2030-01-01T00:00:00.000Z') } : sessionOverride; }, async revoke() {} };
  const aiCredits = {
    ...(!omitOwnerAssertion ? { async assertOwner({ actorId }) { calls.ownerAssertions.push(actorId); return ownerAssertion({ actorId }); } } : {}),
    async readLedger({ limit }) { calls.ledgerReads += 1; if (failLedger) throw new Error('ledger unavailable'); assert.equal(limit, 10_000); return ledger; },
    async adjustLedger(input) { calls.adjustments ||= []; calls.adjustments.push(input); return { duplicate: false, entry: { id: '55555555-5555-4555-8555-555555555555', ...input } }; },
  };
  const provider = { ready: true, mode: 'sandbox' };
  return { stores, sessions, aiCredits, provider, writes, calls };
}
function request(path, method = 'GET', origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example' + path, { method, headers: { Cookie: 'recruitos_session=valid', Origin: origin } });
}
function adjustmentRequest(body, origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example/api/billing/ai-ledger', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=valid', Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('unknown durable sessions are rejected before reading the tenant user store', async () => {
  const h = harness({ session: null });
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.sessionReads, 1);
  assert.equal(h.calls.storeReads, 0);
});

test('billing entitlements are available to authenticated members and never write on GET', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(request('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.plan.id, 'growth');
  assert.equal(body.usage.seats, 2);
  assert.equal(body.usage.activeJobs, 1);
  assert.equal(body.aiCredits.used, 3);
  assert.equal(body.aiCredits.remaining, Number(body.aiCredits.limit) - 3);
  assert.equal(body.enforcement.enabled, true);
  assert.equal(h.writes.length, 0);
  assert.equal(h.calls.ownerAssertions.length, 0);
});

test('subscription and AI ledger reads require the active workspace owner', async () => {
  const h = harness();
  assert.equal((await handleBillingReadRoute(request('/api/billing/subscription'), h)).status, 403);
  assert.equal((await handleBillingReadRoute(request('/api/billing/ai-ledger'), h)).status, 403);
  const ownerHarness = harness({ actor: owner });
  const subscription = await handleBillingReadRoute(request('/api/billing/subscription'), ownerHarness);
  assert.equal(subscription.status, 200);
  const subscriptionBody = await subscription.json();
  assert.equal(subscriptionBody.checkoutMode, 'sandbox');
  assert.equal(subscriptionBody.catalogue.draft, true);
  assert.equal(subscriptionBody.catalogue.version, 1);
  assert.equal(subscriptionBody.checkoutAvailable, false);
  assert.ok(subscriptionBody.catalogue.publicPlans.some((plan) => plan.id === 'growth'));
  assert.equal(subscriptionBody.billingInvoices.length, 1);
  const aiLedger = await handleBillingReadRoute(request('/api/billing/ai-ledger?limit=1'), ownerHarness);
  assert.equal(aiLedger.status, 200);
  const ledgerBody = await aiLedger.json();
  assert.equal(ledgerBody.entries.length, 1);
  assert.equal(ledgerBody.totalEntries, 2);
  assert.deepEqual(ownerHarness.calls.ownerAssertions, [owner.id, owner.id]);
});

test('a stale owner snapshot cannot read billing after the database owner membership is revoked', async () => {
  const h = harness({
    actor: owner,
    ownerAssertion: async () => { throw Object.assign(new Error('membership revoked'), { status: 403 }); },
  });
  const subscription = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  const ledgerResponse = await handleBillingReadRoute(request('/api/billing/ai-ledger'), h);
  assert.equal(subscription.status, 403);
  assert.equal(ledgerResponse.status, 403);
  assert.deepEqual(h.calls.ownerAssertions, [owner.id, owner.id]);
  assert.equal(h.calls.settingsReads, 0);
  assert.equal(h.calls.ledgerReads, 0);
});

test('owner-only billing reads reject an assertion result that does not explicitly allow access', async () => {
  const h = harness({ actor: owner, ownerAssertion: async () => ({ allowed: false }) });
  const response = await handleBillingReadRoute(request('/api/billing/ai-ledger'), h);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'BILLING_OWNER_REQUIRED');
  assert.equal(h.calls.settingsReads, 0);
  assert.equal(h.calls.ledgerReads, 0);
});

test('owner-only billing reads fail closed when the atomic owner assertion is unavailable', async () => {
  const h = harness({ actor: owner, omitOwnerAssertion: true });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'BILLING_OWNER_ASSERTION_UNAVAILABLE');
  assert.equal(h.calls.settingsReads, 0);
  assert.equal(h.calls.ledgerReads, 0);
});

test('billing read routes reject cross-origin requests and fail closed on ledger outage', async () => {
  const h = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(request('/api/billing/subscription', 'GET', 'https://evil.example'), h)).status, 403);
  const failed = harness({ failLedger: true });
  assert.equal((await handleBillingReadRoute(request('/api/billing/entitlements'), failed)).status, 503);
  assert.equal(failed.writes.length, 0);
});



test('expired owner trial is persisted through the atomic tenant RPC and returned as Free', async () => {
  const settings = {
    billing: {
      planId: 'growth',
      enforcementEnabled: true,
      invoices: [{ id: 'INV-EXPIRED' }],
      subscription: {
        status: 'trialing',
        planId: 'growth',
        trialUsed: true,
        trialStartedAt: '2026-11-01T00:00:00.000Z',
        trialEndsAt: '2026-11-15T00:00:00.000Z',
      },
    },
  };
  const persisted = {
    status: 'expired',
    planId: 'free',
    trialUsed: true,
    trialStartedAt: '2026-11-01T00:00:00.000Z',
    trialEndsAt: '2026-11-15T00:00:00.000Z',
    currentPeriodEnd: '2026-11-15T00:00:00.000Z',
    updatedAt: '2026-11-30T00:00:00.000Z',
  };
  const h = harness({
    actor: owner,
    settings,
    subscriptionMutation: async () => ({ saved: true, subscription: persisted }),
  });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), {
    ...h,
    cryptoImpl: { randomUUID: () => '55555555-5555-4555-8555-555555555555' },
    now: () => Date.parse('2026-11-30T00:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.subscription.status, 'expired');
  assert.equal(body.subscription.planId, 'free');
  assert.equal(body.subscription.trialExpired, true);
  assert.equal(body.plan.id, 'free');
  assert.deepEqual(h.calls.subscriptionMutations[0].slice(0, 2), ['expire_trial', null]);
  assert.equal(h.calls.subscriptionMutations[0][2].action, 'expired');
  assert.deepEqual(h.calls.subscriptionMutations[0][2].changedFields, ['status', 'planId']);
  assert.equal(body.billingInvoices[0].id, 'INV-EXPIRED');
});

test('concurrent trial expiry re-reads the committed owner state instead of reporting a false conflict', async () => {
  const expiredSettings = {
    billing: {
      planId: 'growth',
      subscription: {
        status: 'trialing',
        planId: 'growth',
        trialUsed: true,
        trialStartedAt: '2026-11-01T00:00:00.000Z',
        trialEndsAt: '2026-11-15T00:00:00.000Z',
      },
    },
  };
  const persistedSettings = {
    billing: {
      planId: 'free',
      subscription: {
        status: 'expired',
        planId: 'free',
        trialUsed: true,
        trialStartedAt: '2026-11-01T00:00:00.000Z',
        trialEndsAt: '2026-11-15T00:00:00.000Z',
        currentPeriodEnd: '2026-11-15T00:00:00.000Z',
        updatedAt: '2026-11-30T00:00:00.000Z',
      },
    },
  };
  const h = harness({
    actor: owner,
    settings: expiredSettings,
    subscriptionMutation: async () => ({ saved: false, reason: 'not_expired' }),
  });
  let settingsReads = 0;
  h.stores.readStore = async (key) => {
    if (key === 'users') return [owner];
    if (key === 'settings') return settingsReads++ === 0 ? expiredSettings : persistedSettings;
    return {};
  };
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), {
    ...h,
    cryptoImpl: { randomUUID: () => '55555555-5555-4555-8555-555555555555' },
    now: () => Date.parse('2026-11-30T00:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.subscription.status, 'expired');
  assert.equal(body.subscription.trialExpired, false);
  assert.equal(body.plan.id, 'free');
  assert.equal(settingsReads, 2);
  assert.equal(h.calls.subscriptionMutations[0][0], 'expire_trial');
});

test('a non-expired owner trial remains read-only', async () => {
  const settings = {
    billing: {
      planId: 'growth',
      subscription: {
        status: 'trialing',
        planId: 'growth',
        trialUsed: true,
        trialStartedAt: '2026-11-15T00:00:00.000Z',
        trialEndsAt: '2026-12-01T00:00:00.000Z',
      },
    },
  };
  const h = harness({ actor: owner, settings });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), {
    ...h,
    now: () => Date.parse('2026-11-30T00:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).subscription.trialExpired, false);
  assert.equal((h.calls.subscriptionMutations || []).length, 0);
});

test('an expired trial fails closed when the atomic persistence RPC is unavailable', async () => {
  const settings = {
    billing: {
      subscription: {
        status: 'trialing',
        planId: 'growth',
        trialUsed: true,
        trialStartedAt: '2026-11-01T00:00:00.000Z',
        trialEndsAt: '2026-11-15T00:00:00.000Z',
      },
    },
  };
  const h = harness({
    actor: owner,
    settings,
    subscriptionMutation: async () => { throw new Error('database unavailable'); },
  });
  const response = await handleBillingReadRoute(request('/api/billing/subscription'), {
    ...h,
    cryptoImpl: { randomUUID: () => '55555555-5555-4555-8555-555555555555' },
    now: () => Date.parse('2026-11-30T00:00:00.000Z'),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'SUBSCRIPTION_EXPIRY_PERSISTENCE_UNAVAILABLE');
});

test('AI credit adjustment is owner-only, same-origin and sends the session actor with a stable idempotency key', async () => {
  const h = harness({ actor: owner });
  const response = await handleBillingReadRoute(adjustmentRequest({
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), h);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.duplicate, false);
  assert.deepEqual(h.calls.ownerAssertions, [owner.id]);
  assert.deepEqual(h.calls.adjustments, [{
    creditsDelta: 25,
    reason: 'Verified billing correction',
    actorId: owner.id,
    idempotencyKey: 'admin-adjustment:123e4567-e89b-42d3-a456-426614174003',
  }]);
});

test('AI credit adjustment rejects non-owners, cross-origin requests and invalid payloads before the RPC', async () => {
  const nonOwner = harness();
  assert.equal((await handleBillingReadRoute(adjustmentRequest({
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), nonOwner)).status, 403);
  assert.equal((nonOwner.calls.adjustments || []).length, 0);

  const crossOrigin = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(adjustmentRequest({
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }, 'https://evil.example'), crossOrigin)).status, 403);
  assert.equal((crossOrigin.calls.adjustments || []).length, 0);

  const invalid = harness({ actor: owner });
  assert.equal((await handleBillingReadRoute(adjustmentRequest({
    creditsDelta: 0, reason: 'No change', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), invalid)).status, 400);
  assert.equal((invalid.calls.adjustments || []).length, 0);
});

test('AI credit adjustment returns a retry-safe conflict when the atomic repository rejects idempotency reuse', async () => {
  const h = harness({ actor: owner });
  h.aiCredits.adjustLedger = async () => { throw Object.assign(new Error('idempotency conflict'), { status: 409 }); };
  const response = await handleBillingReadRoute(adjustmentRequest({
    creditsDelta: 25, reason: 'Verified billing correction', idempotencyKey: '123e4567-e89b-42d3-a456-426614174003',
  }), h);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'AI_CREDIT_ADJUSTMENT_UNAVAILABLE');
});
