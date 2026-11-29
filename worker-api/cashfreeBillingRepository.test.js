import test from 'node:test';
import assert from 'node:assert/strict';
import { createCashfreeBillingRepository } from './cashfreeBillingRepository.js';

const tenantId = '123e4567-e89b-42d3-a456-426614174000';
const planVersionId = '123e4567-e89b-42d3-a456-426614174001';
const orderId = 'rco_123e4567-e89b-42d3-a456-426614174002';
const base = { supabaseUrl: 'https://project.supabase.co', serviceRoleKey: 'fake-service-key', tenantId };

test('subscription RPCs are tenant-bound and use durable mutation functions', async () => {
  const calls = [];
  const repo = createCashfreeBillingRepository({
    ...base,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ ok: true, status: 'trialing' }), { status: 200 });
    },
  });
  await repo.startTrial({ actorId: 'owner', planVersionId, idempotencyKey: 'trial-0001' });
  await repo.switchFree({ actorId: 'owner', planVersionId, idempotencyKey: 'free-00001' });
  await repo.cancel({ actorId: 'owner', cancelAtPeriodEnd: true, idempotencyKey: 'cancel-0001' });
  assert.deepEqual(calls.map((call) => call.url.split('/').pop()), [
    'recruitos_subscription_start_trial',
    'recruitos_subscription_switch_free',
    'recruitos_subscription_cancel',
  ]);
  assert.equal(calls.every((call) => call.body.p_tenant_id === tenantId), true);
});

test('Cashfree order amount is accepted only from durable order-intent RPC', async () => {
  let captured;
  const repo = createCashfreeBillingRepository({
    ...base,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ ok: true, orderId, amountPaise: 176900, currency: 'INR', status: 'intent' }), { status: 200 });
    },
  });
  const result = await repo.createOrderIntent({ actorId: 'owner', planVersionId, billingInterval: 'monthly', idempotencyKey: 'checkout-0001' });
  assert.equal(captured.url.endsWith('/recruitos_cashfree_create_order_intent'), true);
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_billing_interval, 'monthly');
  assert.equal(result.amountPaise, 176900);
  assert.equal(result.orderId, orderId);
});

test('AI credit top-up intent is tenant-bound and accepts only the durable package price/credits snapshot', async () => {
  let captured;
  const repo = createCashfreeBillingRepository({
    supabaseUrl: base.supabaseUrl, serviceRoleKey: base.serviceRoleKey, tenantId,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) };
      return new Response(JSON.stringify({
        ok: true, orderId, amountPaise: 12345, currency: 'INR',
        credits: 250, validityDays: 90, duplicate: false, status: 'intent',
      }), { status: 200 });
    },
  });
  const result = await repo.createAiCreditTopupIntent({
    actorId: 'owner', packageVersionId: planVersionId, idempotencyKey: 'topup-0001',
  });
  assert.equal(captured.url.endsWith('/recruitos_cashfree_create_ai_credit_topup_intent'), true);
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_package_version_id, planVersionId);
  assert.equal(result.amountPaise, 12345);
  assert.equal(result.credits, 250);
  assert.equal(result.validityDays, 90);
});

test('AI credit top-up repository rejects malformed durable package snapshots', async () => {
  const repo = createCashfreeBillingRepository({
    supabaseUrl: base.supabaseUrl, serviceRoleKey: base.serviceRoleKey, tenantId,
    fetchImpl: async () => new Response(JSON.stringify({
      ok: true, orderId, amountPaise: 12345, currency: 'INR', credits: 0, validityDays: 90,
    }), { status: 200 }),
  });
  await assert.rejects(repo.createAiCreditTopupIntent({
    actorId: 'owner', packageVersionId: planVersionId, idempotencyKey: 'topup-0002',
  }), /invalid/);
});

test('AI credit top-up provider attachment and verified webhook use dedicated durable RPCs', async () => {
  const calls = [];
  const repo = createCashfreeBillingRepository({
    supabaseUrl: base.supabaseUrl, serviceRoleKey: base.serviceRoleKey, tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ ok: true, duplicate: false, outcome: 'ai_credits_granted' }), { status: 200 });
    },
  });
  await repo.attachAiCreditTopupProviderOrder({ actorId: 'owner', orderId, providerOrderId: '778899' });
  await repo.applyAiCreditTopupPaymentEvent({
    tenantId, orderId, providerEventKey: 'payment-1:PAYMENT_SUCCESS', eventType: 'PAYMENT_SUCCESS',
    paymentId: 'payment-1', amountPaise: 12345, currency: 'INR', payloadSha256: 'b'.repeat(64),
  });
  assert.equal(calls[0].url.endsWith('/recruitos_cashfree_attach_ai_credit_topup_provider_order'), true);
  assert.equal(calls[0].body.p_tenant_id, tenantId);
  assert.equal(calls[1].url.endsWith('/recruitos_cashfree_apply_ai_credit_topup_payment_event'), true);
  assert.equal(calls[1].body.p_tenant_id, tenantId);
});

test('webhook resolver uses order ID only and returns tenant routing metadata', async () => {
  let captured;
  const repo = createCashfreeBillingRepository({
    supabaseUrl: base.supabaseUrl, serviceRoleKey: base.serviceRoleKey,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ found: true, orderKind: 'subscription', tenantId, orderId, amountPaise: 176900, currency: 'INR', providerOrderId: '778899', status: 'provider_created' }), { status: 200 });
    },
  });
  const result = await repo.resolveWebhookOrder({ orderId });
  assert.equal(captured.url.endsWith('/recruitos_cashfree_resolve_webhook_order'), true);
  assert.deepEqual(captured.body, { p_order_id: orderId });
  assert.equal(result.tenantId, tenantId);
  assert.equal(result.providerOrderId, '778899');
});

test('webhook application is explicitly tenant-scoped after signed order resolution', async () => {
  let captured;
  const repo = createCashfreeBillingRepository({
    supabaseUrl: base.supabaseUrl, serviceRoleKey: base.serviceRoleKey,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ ok: true, duplicate: false, outcome: 'applied' }), { status: 200 });
    },
  });
  await repo.applyPaymentEvent({
    tenantId, orderId, providerEventKey: 'payment-1:PAYMENT_SUCCESS', eventType: 'PAYMENT_SUCCESS',
    paymentId: 'payment-1', amountPaise: 176900, currency: 'INR', payloadSha256: 'a'.repeat(64),
  });
  assert.equal(captured.body.p_tenant_id, tenantId);
  assert.equal(captured.body.p_amount_paise, 176900);
});

test('invalid tenant identity and failed RPCs do not expose provider/database payloads', async () => {
  assert.throws(() => createCashfreeBillingRepository({ ...base, tenantId: 'not-a-uuid' }), /UUID/);
  const repo = createCashfreeBillingRepository({
    ...base,
    fetchImpl: async () => new Response(JSON.stringify({ secret: 'do-not-return', message: 'internal detail' }), { status: 500 }),
  });
  await assert.rejects(repo.readSubscription({ actorId: 'owner' }), (error) => {
    assert.equal(error.code, 'BILLING_DATABASE_RPC_FAILED');
    assert.equal(error.message.includes('internal detail'), false);
    return true;
  });
});


test('billing read projection is tenant-bound and validates bounded ledger output', async () => {
  let captured;
  const snapshot = {
    available: true,
    subscriptionAvailable: true,
    entitlementActive: true,
    subscription: { status: 'trialing', revision: 2 },
    plan: { id: 'growth', name: 'Growth', status: 'active', version: 1, entitlements: { aiAssistant: true } },
    aiCredits: {
      month: '2026-11', includedCredits: 100, usedCredits: 4, remainingIncludedCredits: 96,
      byTask: { jd: 4 }, updatedAt: '2026-11-28T00:00:00Z',
      bucketBalances: { included: 96, purchased: null, admin: null, unmetered: null }, enforcementEnabled: true,
    },
    entries: [{ id: 'entry-1', entryType: 'usage', bucket: 'included', creditsDelta: -4 }],
    totalEntries: 1,
  };
  const repo = createCashfreeBillingRepository({
    ...base,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) };
      return new Response(JSON.stringify(snapshot), { status: 200 });
    },
  });
  const result = await repo.readBillingSnapshot({ actorId: 'owner', limit: 20 });
  assert.equal(captured.url.endsWith('/recruitos_billing_read'), true);
  assert.deepEqual(captured.body, { p_tenant_id: tenantId, p_actor_id: 'owner', p_limit: 20 });
  assert.equal(result.aiCredits.remainingIncludedCredits, 96);
  assert.equal(result.entries.length, 1);
});

test('billing read projection rejects invalid limits and malformed tenant snapshots', async () => {
  let calls = 0;
  const repo = createCashfreeBillingRepository({
    ...base,
    fetchImpl: async () => { calls += 1; return new Response(JSON.stringify({ available: true }), { status: 200 }); },
  });
  await assert.rejects(repo.readBillingSnapshot({ actorId: 'owner', limit: 0 }), /limit/);
  await assert.rejects(repo.readBillingSnapshot({ actorId: 'owner', limit: 101 }), /limit/);
  await assert.rejects(repo.readBillingSnapshot({ actorId: 'owner' }), /invalid/);
  assert.equal(calls, 1);
});
