import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBillingLifecycleRoute } from './billingLifecycleRoutes.js';

const tenantUser = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', active: true, isOwner: true };
const token = 'billing-session-token-abcdefghijklmnopqrstuvwxyz';
const snapshot = {
  ready: true,
  subscription: { planCode: 'free', planVersion: 1, status: 'active' },
  plan: { code: 'free', version: 1 },
  snapshot: { id: 'opaque-snapshot', planCode: 'free', planVersion: 1, entitlements: { limits: {}, features: {} }, includedAiCredits: 50, enforcementEnabled: true },
};

function req(path, method = 'GET', body, headers = {}) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: { Cookie: 'recruitos_session=' + token, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
function harness({ owner = true, ready = true } = {}) {
  const events = [];
  const stores = { async readStore(key) { events.push('read:' + key); return key === 'users' ? [{ ...tenantUser, isOwner: owner }] : null; } };
  const sessions = { async get() { events.push('session:get'); return { userId: tenantUser.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  const billing = {
    async getSnapshot() { events.push('billing:snapshot'); return ready ? snapshot : { ready: false, reason: 'SUBSCRIPTION_NOT_INITIALIZED' }; },
    async startTrial(input) { events.push({ startTrial: input }); return { ok: true, duplicate: false }; },
    async switchToFree(input) { events.push({ switchToFree: input }); return { ok: true, duplicate: true }; },
    async cancelAtPeriodEnd(input) { events.push({ cancel: input }); return { ok: true, duplicate: false }; },
    async listLedger(limit) { events.push({ listLedger: limit }); return [{ id: 'entry' }]; },
  };
  return { events, stores, sessions, billing };
}

test('AI usage endpoint returns only the durable included-credit snapshot', async () => {
  const h = harness();
  h.billing.getAiCreditSnapshot = async (month) => {
    assert.equal(month, new Date().toISOString().slice(0, 7));
    return { ready: true, source: 'durable', snapshotId: '323e4567-e89b-42d3-a456-426614174002', planId: 'free', planVersion: 1, includedCredits: 50, usedCredits: 7, enforcementEnabled: true };
  };
  const response = await handleBillingLifecycleRoute(req('/api/ai/usage'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.remainingCredits, 43);
  assert.deepEqual(body.pendingBuckets, ['purchased', 'admin']);
  assert.equal(body.source, 'durable');
});

test('entitlements and subscription reads come only from durable snapshots', async () => {
  const h = harness();
  const response = await handleBillingLifecycleRoute(req('/api/billing/entitlements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'durable');
  assert.equal(body.entitlementSnapshot.planVersion, 1);
  assert.equal(h.events.includes('read:settings'), false);
});

test('missing durable subscription snapshot fails closed without JSON settings fallback', async () => {
  const h = harness({ ready: false });
  const response = await handleBillingLifecycleRoute(req('/api/billing/subscription'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'SUBSCRIPTION_NOT_INITIALIZED');
  assert.equal(h.events.includes('read:settings'), false);
});

test('subscription mutations require owner and idempotency header', async () => {
  const h = harness({ owner: false });
  const denied = await handleBillingLifecycleRoute(req('/api/billing/subscription', 'POST', { action: 'switch_to_free' }, { 'Idempotency-Key': 'free-1' }), h);
  assert.equal(denied.status, 403);
  const missingKey = await handleBillingLifecycleRoute(req('/api/billing/subscription', 'POST', { action: 'switch_to_free' }), harness());
  assert.equal(missingKey.status, 400);
});

test('start trial uses versioned plan identity and idempotency key', async () => {
  const h = harness();
  const response = await handleBillingLifecycleRoute(req('/api/billing/subscription', 'POST', { action: 'start_trial', planCode: 'growth', planVersion: 3 }, { 'Idempotency-Key': 'trial-1' }), h);
  assert.equal(response.status, 202);
  const responseBody = await response.json();
  assert.equal(responseBody.action, 'start_trial');
  assert.equal('result' in responseBody, false);
  assert.equal(JSON.stringify(responseBody).includes('tenant_id'), false);
  const call = h.events.find((item) => item?.startTrial);
  assert.deepEqual(call.startTrial, { planCode: 'growth', planVersion: 3, actorId: tenantUser.id, idempotencyKey: 'trial-1' });
});

test('free transition and cancellation use durable idempotent RPC adapters', async () => {
  const free = harness();
  const freeResponse = await handleBillingLifecycleRoute(req('/api/billing/subscription', 'POST', { action: 'switch_to_free' }, { 'Idempotency-Key': 'free-1' }), free);
  assert.equal(freeResponse.status, 200);
  assert.equal(free.events.some((item) => item?.switchToFree), true);
  const cancel = harness();
  const cancelResponse = await handleBillingLifecycleRoute(req('/api/billing/subscription', 'POST', { action: 'cancel_at_period_end' }, { 'Idempotency-Key': 'cancel-1' }), cancel);
  assert.equal(cancelResponse.status, 202);
  assert.equal(cancel.events.some((item) => item?.cancel), true);
});

test('AI ledger read is owner-only and uses durable repository', async () => {
  const h = harness();
  const response = await handleBillingLifecycleRoute(req('/api/billing/ai-ledger?limit=25'), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source, 'durable_append_only_ledger');
  assert.equal(h.events.some((item) => item?.listLedger === 25), true);
  const denied = await handleBillingLifecycleRoute(req('/api/billing/ai-ledger'), harness({ owner: false }));
  assert.equal(denied.status, 403);
});

test('billing route enforces same-origin and rejects unsupported methods', async () => {
  const h = harness();
  assert.equal((await handleBillingLifecycleRoute(req('/api/billing/entitlements', 'POST', {}, { Origin: 'https://attacker.example' }), h)).status, 403);
  assert.equal((await handleBillingLifecycleRoute(req('/api/billing/entitlements', 'POST', {}), h)).status, 405);
});
