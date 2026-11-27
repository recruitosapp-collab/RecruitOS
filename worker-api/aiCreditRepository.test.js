import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiCreditReservationRepository } from './aiCreditRepository.js';

const tenantA = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const tenantB = 'a1c5e3d0-5b2a-4d4e-8f10-112233445566';
const reservationId = 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab';
const secret = 'fake-service-role-secret-not-real';

function input(overrides = {}) {
  return {
    month: '2026-11', task: 'cv', generationId: '123e4567-e89b-42d3-a456-426614174000',
    includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true,
    actorId: 'owner-1', entitlementSnapshotId: '323e4567-e89b-42d3-a456-426614174002', planId: 'free', planVersion: '1', ...overrides,
  };
}

test('reserve calls the tenant-bound durable RPC with normalized fields', async () => {
  let call;
  const repository = createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenantA,
    fetchImpl: async (url, init) => {
      call = { url: String(url), init };
      return Response.json({
        allowed: true, duplicate: false, status: 'reserved',
        reservationId, bucket: 'included',
        check: { limit: 50, used: 2, remaining: 47 },
      });
    },
  });
  const result = await repository.reserve(input({ tenantId: tenantB, includedCredits: 999 }));
  assert.equal(result.allowed, true);
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_ai_credit_reserve_with_snapshot');
  assert.equal(call.init.headers.apikey, secret);
  assert.equal(call.init.headers.Authorization, 'Bearer ' + secret);
  const body = JSON.parse(call.init.body);
  assert.equal(body.p_tenant_id, tenantA);
  assert.equal(body.p_included_credits, 999);
  assert.equal(body.p_generation_id, '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(body.p_ttl_seconds, 900);
  assert.equal(body.p_entitlement_snapshot_id, '323e4567-e89b-42d3-a456-426614174002');
  assert.equal(body.p_plan_code, 'free');
  assert.equal(body.p_plan_version, 1);
  assert.equal(JSON.stringify(body).includes(secret), false);
});

test('reserve rejects invalid credit inputs before making a request', async () => {
  let calls = 0;
  const repository = createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenantA,
    fetchImpl: async () => { calls++; return Response.json({}); },
  });
  await assert.rejects(repository.reserve(input({ includedCredits: 1.5 })));
  assert.equal(calls, 0);
});


test('reserve rejects missing or malformed entitlement snapshot before network access', async () => {
  let calls = 0;
  const repository = createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenantA,
    fetchImpl: async () => { calls++; return Response.json({}); },
  });
  await assert.rejects(repository.reserve(input({ entitlementSnapshotId: '' })));
  await assert.rejects(repository.reserve(input({ planVersion: 'draft-v1' })));
  assert.equal(calls, 0);
});

test('settle calls the tenant-bound success RPC and normalizes the committed entry', async () => {
  let call;
  const repository = createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenantA,
    fetchImpl: async (url, init) => {
      call = { url: String(url), init };
      return Response.json({
        allowed: true, duplicate: false, status: 'committed',
        entry: { id: reservationId, entry_type: 'usage', credits_delta: -1 },
      });
    },
  });
  const result = await repository.settle({
    generationId: '123e4567-e89b-42d3-a456-426614174000', outcome: 'success', tenantId: tenantB,
  });
  assert.equal(result.status, 'committed');
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_ai_credit_settle_reservation');
  assert.deepEqual(JSON.parse(call.init.body), {
    p_tenant_id: tenantA,
    p_generation_id: '123e4567-e89b-42d3-a456-426614174000',
    p_outcome: 'success',
  });
});

test('settle rejects invalid identity and outcome before network access', async () => {
  let calls = 0;
  const repository = createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenantA,
    fetchImpl: async () => { calls++; return Response.json({}); },
  });
  await assert.rejects(repository.settle({ generationId: ' x ', outcome: 'success' }));
  await assert.rejects(repository.settle({ generationId: 'x', outcome: 'charge' }));
  assert.equal(calls, 0);
});

test('provider error bodies and secrets are not echoed to callers', async () => {
  const repository = createAiCreditReservationRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenantA,
    fetchImpl: async () => new Response('provider-body-with-sensitive-details', { status: 500 }),
  });
  await assert.rejects(repository.reserve(input()), (error) => {
    assert.doesNotMatch(error.message, /provider-body|fake-service-role-secret/);
    return true;
  });
});

test('repository rejects invalid origins, tenant IDs and missing secrets', () => {
  const base = { serviceRoleKey: secret, tenantId: tenantA, fetchImpl: async () => Response.json({}) };
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'http://example.supabase.co' }));
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'https://user:pass@example.supabase.co' }));
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'https://example.supabase.co', tenantId: 'bad' }));
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'https://example.supabase.co', serviceRoleKey: '' }));
});
