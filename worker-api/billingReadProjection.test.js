import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAiCreditReservationRepository } from './aiCreditRepository.js';

const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const actor = '11111111-1111-4111-8111-111111111111';
const planVersionId = '323e4567-e89b-42d3-a456-426614174000';
const entryId = '44444444-4444-4444-8444-444444444444';
const secret = 'fake-service-role-secret-not-real';

function repository(fetchImpl) {
  return createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: secret,
    tenantId: tenant,
    fetchImpl,
  });
}
function billingProjection() {
  return {
    available: true,
    subscriptionAvailable: true,
    entitlementActive: true,
    subscription: {
      status: 'trialing', planVersionId, billingInterval: null, trialUsed: true,
      trialStartedAt: '2026-11-30T00:00:00Z', trialEndsAt: '2026-12-14T00:00:00Z',
      currentPeriodStart: null, currentPeriodEnd: null, graceEndsAt: null,
      cancelAtPeriodEnd: false, cancelledAt: null, revision: 3,
    },
    plan: {
      id: 'growth', name: 'Growth', status: 'active', version: 2, currency: 'INR',
      monthlyPricePaise: 149900, annualPricePaise: 1499000, includedAiCredits: 600,
      trialDays: 14, entitlements: { limits: { seats: 5 }, features: { ats: 'full' } },
    },
    aiCredits: {
      month: '2026-11', includedCredits: 600, usedCredits: 3, remainingIncludedCredits: 597,
      byTask: { cv: 3 }, updatedAt: '2026-11-29T00:00:00Z',
      bucketBalances: { included: 597, purchased: null, admin: null, unmetered: null },
      enforcementEnabled: false,
    },
    entries: [{
      id: entryId, entryType: 'usage', bucket: 'included', creditsDelta: -3, month: '2026-11',
      task: 'cv', referenceId: '123e4567-e89b-42d3-a456-426614174000',
      reason: 'Successful CV analysis', actorId: actor,
      createdAt: '2026-11-29T00:00:00Z', expiresAt: null,
    }],
    totalEntries: 1,
  };
}
function publishedCatalogue() {
  return {
    available: true, draft: false, version: 2,
    publicPlans: [{
      id: 'growth', name: 'Growth', versionId: planVersionId, version: 2, currency: 'INR',
      monthlyPricePaise: 149900, annualPricePaise: 1499000, includedAiCredits: 600,
      trialDays: 14, limits: { seats: 5 }, features: { ats: 'full' },
      signupEnabled: true, effectiveAt: '2026-11-30T00:00:00Z',
    }],
  };
}

test('billing read RPC is tenant/actor bound and validates the durable subscription, credit and ledger projection', async () => {
  let call;
  const repo = repository(async (url, init) => {
    call = { url: String(url), init };
    return Response.json(billingProjection());
  });
  const result = await repo.readBillingProjection({ actorId: actor, limit: 25 });
  assert.equal(new URL(call.url).pathname, '/rest/v1/rpc/recruitos_billing_read');
  assert.deepEqual(JSON.parse(call.init.body), { p_tenant_id: tenant, p_actor_id: actor, p_limit: 25 });
  assert.equal(result.subscription.planVersionId, planVersionId);
  assert.equal(result.plan.id, 'growth');
  assert.equal(result.aiCredits.remainingIncludedCredits, 597);
  assert.deepEqual(result.entries[0], {
    id: entryId, type: 'usage', bucket: 'included', creditsDelta: -3, month: '2026-11',
    task: 'cv', referenceId: '123e4567-e89b-42d3-a456-426614174000',
    reason: 'Successful CV analysis', actorId: actor, createdAt: '2026-11-29T00:00:00Z',
  });
  assert.equal(call.init.headers.Authorization, 'Bearer ' + secret);
});

test('billing read projection rejects malformed or over-limit database responses', async () => {
  const malformed = repository(async () => Response.json({ ...billingProjection(), available: false }));
  await assert.rejects(malformed.readBillingProjection({ actorId: actor, limit: 10 }));
  let called = false;
  const invalidLimit = repository(async () => { called = true; return Response.json(billingProjection()); });
  await assert.rejects(invalidLimit.readBillingProjection({ actorId: actor, limit: 101 }));
  await assert.rejects(invalidLimit.readBillingProjection({ actorId: 'not-a-uuid', limit: 10 }));
  assert.equal(called, false);
});

test('published plan catalogue RPC is tenant-owner bound and converts immutable paise values for the UI', async () => {
  let call;
  const repo = repository(async (url, init) => {
    call = { url: String(url), init };
    return Response.json(publishedCatalogue());
  });
  const result = await repo.readPublishedPlanCatalogue({ actorId: actor });
  assert.equal(new URL(call.url).pathname, '/rest/v1/rpc/recruitos_billing_plan_catalogue_read');
  assert.deepEqual(JSON.parse(call.init.body), { p_tenant_id: tenant, p_actor_id: actor });
  assert.equal(result.draft, false);
  assert.equal(result.publicPlans[0].versionId, planVersionId);
  assert.equal(result.publicPlans[0].monthlyPriceInr, 1499);
  assert.equal(result.publicPlans[0].annualPriceInr, 14990);
  assert.equal(result.publicPlans[0].signupEnabled, true);
});

test('published plan catalogue fails closed on inconsistent draft metadata or a missing immutable version ID', async () => {
  const emptyButPublished = repository(async () => Response.json({ available: true, draft: false, version: 2, publicPlans: [] }));
  await assert.rejects(emptyButPublished.readPublishedPlanCatalogue({ actorId: actor }));
  const noVersion = repository(async () => {
    const data = publishedCatalogue();
    data.publicPlans[0].versionId = '';
    return Response.json(data);
  });
  await assert.rejects(noVersion.readPublishedPlanCatalogue({ actorId: actor }));
});

test('subscription expiry reconciliation is tenant-pinned and validates its result', async () => {
  let call;
  const repo = repository(async (url, init) => {
    call = { url: String(url), init };
    return Response.json({ ok: true, changed: true, status: 'expired', revision: 4 });
  });
  const result = await repo.reconcileSubscriptionExpiry();
  assert.equal(new URL(call.url).pathname, '/rest/v1/rpc/recruitos_subscription_reconcile_expiry');
  assert.deepEqual(JSON.parse(call.init.body), { p_tenant_id: tenant });
  assert.deepEqual(result, { ok: true, changed: true, status: 'expired', revision: 4 });
});

test('trial and Free-plan mutations use immutable plan-version IDs and stable tenant idempotency keys', async () => {
  const calls = [];
  const repo = repository(async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return new URL(url).pathname.endsWith('recruitos_subscription_start_trial')
      ? Response.json({ ok: true, duplicate: false, status: 'trialing', trialEndsAt: '2026-12-14T00:00:00Z', revision: 4 })
      : Response.json({ ok: true, duplicate: true, status: 'free', revision: 5 });
  });
  const trial = await repo.startTrial({ actorId: actor, planVersionId, idempotencyKey: 'trial:12345678' });
  const free = await repo.switchToFree({ actorId: actor, planVersionId, idempotencyKey: 'free:12345678' });
  assert.equal(trial.status, 'trialing');
  assert.equal(free.status, 'free');
  assert.equal(free.duplicate, true);
  assert.deepEqual(calls.map((call) => call.body), [
    { p_tenant_id: tenant, p_actor_id: actor, p_plan_version_id: planVersionId, p_idempotency_key: 'trial:12345678' },
    { p_tenant_id: tenant, p_actor_id: actor, p_free_plan_version_id: planVersionId, p_idempotency_key: 'free:12345678' },
  ]);
});

test('subscription mutation rejects invalid actor, plan version or idempotency key before RPC', async () => {
  let called = false;
  const repo = repository(async () => { called = true; return Response.json({}); });
  await assert.rejects(repo.startTrial({ actorId: 'bad', planVersionId, idempotencyKey: 'trial:12345678' }));
  await assert.rejects(repo.startTrial({ actorId: actor, planVersionId: 'bad', idempotencyKey: 'trial:12345678' }));
  await assert.rejects(repo.switchToFree({ actorId: actor, planVersionId, idempotencyKey: 'bad key' }));
  assert.equal(called, false);
});

test('a duplicate trial start replays its original status even after the live subscription changes', async () => {
  const repo = repository(async () => Response.json({
    ok: true, duplicate: true, status: 'trialing', trialEndsAt: '2026-12-14T00:00:00Z', revision: 4,
  }));
  const result = await repo.startTrial({ actorId: actor, planVersionId, idempotencyKey: 'trial:12345678' });
  assert.equal(result.duplicate, true);
  assert.equal(result.status, 'trialing');
  assert.equal(result.trialEndsAt, '2026-12-14T00:00:00Z');
});

test('billing catalogue migration requires owner authorization, published metadata and immutable versions', () => {
  const migrationUrl = new URL('../supabase/migrations/20261130160000_recruitos_billing_published_plan_catalogue.sql', import.meta.url);
  const sql = readFileSync(fileURLToPath(migrationUrl), 'utf8');
  assert.match(sql, /add column if not exists display_name text/i);
  assert.match(sql, /new.display_name is null/i);
  assert.match(sql, /pv.display_name as name/i);
  assert.match(sql, /coalesce\\(nullif\\(pg_catalog\\.btrim\\(v_plan\\.display_name\\), ''\\), p\\.name\\)/i);
  assert.match(sql, /add column if not exists is_public boolean not null default false/i);
  assert.match(sql, /add column if not exists signup_enabled boolean not null default false/i);
  assert.match(sql, /published_at is not null/i);
  assert.match(sql, /published_by is null/i);
  assert.match(sql, /publication_reason is null/i);
  assert.match(sql, /Published RecruitOS plan-version terms are immutable/i);
  assert.match(sql, /perform public\.recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id\)/i);
  assert.match(sql, /pv\.status = 'published'/i);
  assert.match(sql, /pv\.is_public = true/i);
  assert.match(sql, /pv\.published_at <= v_now/i);
  assert.match(sql, /pv\.effective_at <= v_now/i);
  assert.match(sql, /revoke all on function public\.recruitos_billing_plan_catalogue_read\(uuid, text\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.recruitos_billing_plan_catalogue_read\(uuid, text\) to service_role/i);
  assert.match(sql, /pv\\.signup_enabled = true/i);
  assert.match(sql, /length\\(pg_catalog\\.btrim\\(pv\\.published_by\\)\\) between 3 and 320/i);
  assert.match(sql, /recruitos_cashfree_create_order_intent[\\s\\S]*?pv\\.signup_enabled = true/i);
  assert.match(sql, /recruitos_subscription_start_trial[\\s\\S]*?pv\\.signup_enabled = true/i);
  assert.match(sql, /v_event\\.metadata ->> 'subscriptionRevision'/i);
  assert.doesNotMatch(sql, /insert into public\.(plans|plan_versions)/i);
});
