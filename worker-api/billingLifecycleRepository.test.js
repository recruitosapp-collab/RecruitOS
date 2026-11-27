import test from 'node:test';
import assert from 'node:assert/strict';
import { createBillingLifecycleRepository } from './billingLifecycleRepository.js';

const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const secret = 'fake-service-role-secret-not-real';

test('billing snapshot reconciles lifecycle before reading tenant-bound durable state', async () => {
  const calls = [];
  const repo = createBillingLifecycleRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return Response.json(calls.length === 1
        ? { ok: true, changed: false }
        : { ready: true, subscription: { planCode: 'free', planVersion: 1 }, plan: { code: 'free', version: 1 }, snapshot: { id: '323e4567-e89b-42d3-a456-426614174002', planCode: 'free', planVersion: 1, entitlements: {} } });
    },
  });
  const result = await repo.getSnapshot();
  assert.equal(result.ready, true);
  assert.match(calls[0].url, /recruitos_billing_reconcile_lifecycle$/);
  assert.match(calls[1].url, /recruitos_billing_get_snapshot$/);
  assert.deepEqual(calls[0].body, { p_tenant_id: tenant });
});

test('billing snapshot rejects mismatched plan version and snapshot identity', async () => {
  let count = 0;
  const repo = createBillingLifecycleRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant,
    fetchImpl: async () => Response.json(++count === 1 ? { ok: true } : {
      ready: true, subscription: { planCode: 'free', planVersion: 1 },
      plan: { code: 'free', version: 1 },
      snapshot: { id: '323e4567-e89b-42d3-a456-426614174002', planCode: 'growth', planVersion: 2, entitlements: {} },
    }),
  });
  await assert.rejects(repo.getSnapshot());
});

test('trial, free-plan and cancellation mutations use the closure tenant and idempotency key', async () => {
  const calls = [];
  const repo = createBillingLifecycleRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant,
    fetchImpl: async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return Response.json({ ok: true }); },
  });
  await repo.startTrial({ planCode: 'growth', planVersion: 3, actorId: 'owner-1', idempotencyKey: 'trial-1' });
  await repo.switchToFree({ actorId: 'owner-1', idempotencyKey: 'free-1' });
  await repo.cancelAtPeriodEnd({ actorId: 'owner-1', idempotencyKey: 'cancel-1' });
  assert.deepEqual(calls.map((call) => call.body.p_tenant_id), [tenant, tenant, tenant]);
  assert.deepEqual(calls.map((call) => call.body.p_idempotency_key), ['trial-1', 'free-1', 'cancel-1']);
});

test('AI usage snapshot is read from the durable tenant-bound entitlement RPC', async () => {
  let captured;
  const repo = createBillingLifecycleRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant,
    fetchImpl: async (url, init) => {
      captured = { url: String(url), body: JSON.parse(init.body) };
      return Response.json({ ready: true, source: 'durable', snapshotId: '323e4567-e89b-42d3-a456-426614174002', planId: 'free', planVersion: 1, includedCredits: 50, priorUsageCredits: 7, enforcementEnabled: true });
    },
  });
  const snapshot = await repo.getAiCreditSnapshot('2026-11');
  assert.equal(snapshot.usedCredits, 7);
  assert.equal(snapshot.remainingCredits, undefined);
  assert.match(captured.url, /recruitos_billing_get_ai_credit_snapshot$/);
  assert.deepEqual(captured.body, { p_tenant_id: tenant, p_month: '2026-11' });
});

test('ledger read is explicitly tenant filtered and bounded', async () => {
  let captured;
  const repo = createBillingLifecycleRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return Response.json([]); },
  });
  assert.deepEqual(await repo.listLedger(999), []);
  assert.equal(captured.url.searchParams.get('tenant_id'), 'eq.' + tenant);
  assert.equal(captured.url.searchParams.get('limit'), '100');
  assert.equal(captured.init.method, 'GET');
});

test('repository rejects invalid tenant, service key and idempotency identity', async () => {
  assert.throws(() => createBillingLifecycleRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: 'bad' }));
  const repo = createBillingLifecycleRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant, fetchImpl: async () => Response.json({}) });
  await assert.rejects(repo.startTrial({ planCode: 'growth', planVersion: 1, actorId: 'owner', idempotencyKey: 'bad key' }));
});
