import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingReadRoute } from './billingReadRoutes.js';
import { createTenantStoreRepository } from './tenantStore.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const owner = { id: '11111111-1111-4111-8111-111111111111', name: 'Workspace Owner', email: 'owner@example.test', active: true, isOwner: true };
const member = { id: '22222222-2222-4222-8222-222222222222', name: 'Workspace Member', email: 'member@example.test', active: true, isOwner: false };
const fixedNow = Date.parse('2026-11-30T00:00:00.000Z');

function harness({ actor = owner, settings, conflict, failure } = {}) {
  const calls = [];
  const stores = {
    async readStore(key) {
      if (key === 'users') return [owner, member];
      if (key === 'settings') return settings || { billing: { planId: 'growth', subscription: { status: 'free', planId: 'growth', trialUsed: false } } };
      return {};
    },
    async updateSubscriptionWithAudit(action, planId, auditEvent) {
      calls.push({ action, planId, auditEvent });
      if (failure) throw failure;
      if (conflict) return { saved: false, reason: conflict, subscription: null };
      return {
        saved: true,
        reason: null,
        subscription: action === 'start_trial'
          ? { status: 'trialing', planId, trialUsed: true, trialStartedAt: auditEvent.at, trialEndsAt: '2026-12-14T00:00:00.000Z' }
          : { status: 'free', planId: 'free', trialUsed: false, updatedAt: auditEvent.at },
      };
    },
  };
  const sessions = { async get() { return { userId: actor.id, expiresAt: fixedNow + 60_000 }; }, async revoke() {} };
  return {
    stores, sessions, aiCredits: { async readLedger() { return []; } }, provider: { ready: true, mode: 'sandbox' },
    cryptoImpl: { randomUUID: () => '33333333-3333-4333-8333-333333333333' },
    now: () => fixedNow,
    calls,
  };
}

function post(body, origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example/api/billing/subscription', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=valid', Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('billing route registry enables POST subscription only through the billing-read family', () => {
  const enabled = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription', method: 'POST', isPreview: true,
    env: { RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' },
  });
  assert.equal(enabled.group, 'billing-read');
  assert.equal(enabled.methodAllowed, true);
});

test('owner trial start uses atomic settings+audit RPC and returns trial entitlements', async () => {
  const h = harness();
  const response = await handleBillingReadRoute(post({ action: 'start_trial', planId: 'growth' }), h);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.subscription.status, 'trialing');
  assert.equal(body.plan.id, 'growth');
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].action, 'start_trial');
  assert.equal(h.calls[0].planId, 'growth');
  assert.equal(h.calls[0].auditEvent.actorId, owner.id);
  assert.deepEqual(h.calls[0].auditEvent.changedFields, ['status', 'planId', 'trialStartedAt', 'trialEndsAt']);
});

test('owner free downgrade supports switch_to_free and change_plan free', async () => {
  for (const action of ['switch_to_free', 'change_plan']) {
    const h = harness();
    const response = await handleBillingReadRoute(post(action === 'change_plan' ? { action, planId: 'free' } : { action }), h);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).plan.id, 'free');
    assert.equal(h.calls[0].action, 'switch_to_free');
  }
});

test('subscription mutation rejects members, cross-origin calls and paid checkout actions', async () => {
  const nonOwner = harness({ actor: member });
  const denied = await handleBillingReadRoute(post({ action: 'start_trial', planId: 'growth' }), nonOwner);
  assert.equal(denied.status, 403);
  assert.equal(nonOwner.calls.length, 0);

  const crossOrigin = harness();
  const cross = await handleBillingReadRoute(post({ action: 'switch_to_free' }, 'https://attacker.example'), crossOrigin);
  assert.equal(cross.status, 403);
  assert.equal(crossOrigin.calls.length, 0);

  const checkout = harness();
  const checkoutResponse = await handleBillingReadRoute(post({ action: 'start_checkout', planId: 'growth' }), checkout);
  assert.equal(checkoutResponse.status, 409);
  assert.equal((await checkoutResponse.json()).code, 'CASHFREE_CHECKOUT_ROUTE_REQUIRED');
  assert.equal(checkout.calls.length, 0);
});

test('subscription mutation handles consumed trial conflicts and persistence outages', async () => {
  const used = harness({ settings: { billing: { planId: 'growth', subscription: { status: 'free', planId: 'growth', trialUsed: true } } } });
  const usedResponse = await handleBillingReadRoute(post({ action: 'start_trial', planId: 'growth' }), used);
  assert.equal(usedResponse.status, 409);
  assert.equal(used.calls.length, 0);

  const conflict = harness({ conflict: 'trial_already_used' });
  const conflictResponse = await handleBillingReadRoute(post({ action: 'start_trial', planId: 'growth' }), conflict);
  assert.equal(conflictResponse.status, 409);

  const failed = harness({ failure: Object.assign(new Error('database unavailable'), { status: 503 }) });
  const failedResponse = await handleBillingReadRoute(post({ action: 'switch_to_free' }), failed);
  assert.equal(failedResponse.status, 503);
});

test('tenant repository sends the tenant and authenticated owner with the audit event to the atomic RPC', async () => {
  let captured;
  const auditEvent = {
    id: '33333333-3333-4333-8333-333333333333',
    actorId: owner.id, actorName: owner.name, action: 'started',
    entityType: 'Subscription trial', entityId: 'growth',
    changedFields: ['status', 'planId', 'trialStartedAt', 'trialEndsAt'],
    at: '2026-11-30T00:00:00.000Z',
  };
  const repository = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-preview.supabase.co',
    serviceRoleKey: 'server-only-test-key',
    tenantId,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ saved: true, subscription: { status: 'trialing', planId: 'growth' } });
    },
  });
  const result = await repository.updateSubscriptionWithAudit('start_trial', 'growth', auditEvent);
  assert.equal(result.saved, true);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_owner_update_workspace_subscription');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: tenantId, p_actor_id: owner.id, p_action: 'start_trial', p_plan_id: 'growth', p_audit_event: auditEvent,
  });
});

test('tenant repository rejects invalid action and actor before making an RPC request', async () => {
  let calls = 0;
  const repository = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-preview.supabase.co', serviceRoleKey: 'server-only-test-key', tenantId,
    fetchImpl: async () => { calls += 1; return Response.json({ saved: false }); },
  });
  await assert.rejects(repository.updateSubscriptionWithAudit('start_trial', 'enterprise', { actorId: 'not-a-uuid' }), /action is invalid/);
  await assert.rejects(repository.updateSubscriptionWithAudit('switch_to_free', null, { actorId: 'not-a-uuid' }), /audit actor ID is invalid/);
  assert.equal(calls, 0);
});
