import test from 'node:test';
import assert from 'node:assert/strict';
import { createCashfreeBillingRepository } from './cashfreeBillingRepository.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const actorId = '123e4567-e89b-42d3-a456-426614174000';
const orderId = 'rco_123e4567-e89b-42d3-a456-426614174001';

test('billing RPC repository pins every owner operation to its configured tenant', async () => {
  const calls = [];
  const repository = createCashfreeBillingRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'service-role-test',
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), payload: JSON.parse(init.body) });
      const name = String(url).split('/').pop();
      const data = name === 'recruitos_cashfree_create_order_intent'
        ? { ok: true, orderId, amountPaise: 176900, currency: 'INR' }
        : name === 'recruitos_cashfree_resolve_webhook_order'
          ? { found: true, tenantId, orderId, orderKind: 'subscription', amountPaise: 176900, currency: 'INR', providerOrderId: '123' }
          : { ok: true };
      return { ok: true, status: 200, json: async () => data };
    },
  });
  await repository.assertOwner({ actorId });
  await repository.createSubscriptionOrderIntent({ actorId, planVersionId: actorId, billingInterval: 'monthly', idempotencyKey: 'checkout-key-123' });
  await repository.attachSubscriptionProviderOrder({ actorId, orderId, providerOrderId: '123' });
  const resolved = await repository.resolveWebhookOrder({ orderId });
  assert.equal(resolved.tenantId, tenantId);
  const tenantScopedCalls = calls.filter((call) => call.payload.p_tenant_id !== undefined);
  assert.ok(tenantScopedCalls.length >= 3);
  assert.ok(tenantScopedCalls.every((call) => call.payload.p_tenant_id === tenantId));
  const resolverCall = calls.find((call) => call.url.endsWith('/recruitos_cashfree_resolve_webhook_order'));
  assert.equal(resolverCall.payload.p_tenant_id, undefined);
  assert.equal(calls[1].payload.p_actor_id, actorId);
});

test('webhook apply uses only the persisted order tenant supplied by the resolver', async () => {
  const resolvedTenant = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  let payload;
  const repository = createCashfreeBillingRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'service-role-test',
    tenantId,
    fetchImpl: async (url, init) => {
      payload = JSON.parse(init.body);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  });
  await repository.applyPaymentEvent({
    tenantId: resolvedTenant,
    orderId,
    providerEventKey: 'cashfree:p1:PAYMENT_SUCCESS',
    eventType: 'PAYMENT_SUCCESS',
    paymentId: 'p1',
    amountPaise: 176900,
    currency: 'INR',
    payloadSha256: 'a'.repeat(64),
  });
  assert.equal(payload.p_tenant_id, resolvedTenant);
  await assert.rejects(repository.applyPaymentEvent({
    tenantId: 'not-a-tenant',
    orderId,
    providerEventKey: 'cashfree:p2:PAYMENT_SUCCESS',
    eventType: 'PAYMENT_SUCCESS',
    paymentId: 'p2',
    amountPaise: 176900,
    currency: 'INR',
    payloadSha256: 'b'.repeat(64),
  }));
});
