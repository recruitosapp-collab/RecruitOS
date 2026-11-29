import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiCreditReservationRepository } from './aiCreditRepository.js';
const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const actor = tenant;
const generation = '123e4567-e89b-42d3-a456-426614174000';
const snapshot = '323e4567-e89b-42d3-a456-426614174000';
const reservation = 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab';
const secret = 'fake-service-role-secret-not-real';
function create(fetchImpl) { return createAiCreditReservationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant, fetchImpl }); }

test('owner assertion is tenant-bound and uses the session-derived actor', async () => {
  let call;
  const repository = create(async (url, init) => {
    call = { url: String(url), init };
    return new Response(null, { status: 204 });
  });
  const result = await repository.assertOwner({ actorId: actor });
  assert.equal(result.allowed, true);
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_assert_ai_consent_owner');
  assert.deepEqual(JSON.parse(call.init.body), { p_tenant_id: tenant, p_actor_id: actor });
});
test('owner assertion exposes only HTTP status on failure', async () => {
  const repository = create(async () => new Response('sensitive-database-body', { status: 403 }));
  await assert.rejects(repository.assertOwner({ actorId: actor }), (error) => {
    assert.equal(error.status, 403);
    assert.doesNotMatch(error.message, /sensitive-database-body|fake-service-role-secret/);
    return true;
  });
});
test('reads a durable plan-versioned AI snapshot with tenant and actor bound in the repository', async () => {
  let call;
  const repository = create(async (url, init) => { call = { url: String(url), init }; return Response.json({ available: true, snapshotId: snapshot, planId: 'free', planVersion: 'free:1', includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: false }); });
  const result = await repository.getAiCreditSnapshot({ actorId: actor, generationId: generation, month: '2026-11' });
  assert.equal(result.source, 'durable'); assert.equal(result.snapshotId, snapshot);
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_get_ai_credit_snapshot');
  const body = JSON.parse(call.init.body); assert.equal(body.p_tenant_id, tenant); assert.equal(body.p_actor_id, actor); assert.equal(body.p_generation_id, generation); assert.equal('tenantId' in body, false);
});
test('an unavailable plan snapshot fails closed', async () => {
  const repository = create(async () => Response.json({ available: false, reason: 'SUBSCRIPTION_NOT_PROVISIONED' }));
  await assert.rejects(repository.getAiCreditSnapshot({ actorId: actor, generationId: generation, month: '2026-11' }));
});
test('consent authorization sends only opaque references and metadata to its RPC', async () => {
  let call;
  const repository = create(async (url, init) => { call = { url: String(url), init }; return Response.json({ allowed: true, auditReference: reservation }); });
  const result = await repository.authorizeAndAudit({ actorId: actor, generationId: generation, task: 'cv', provider: 'gemini', purpose: 'external_ai_processing', subjectRefs: [snapshot] });
  assert.equal(result.allowed, true); const body = JSON.parse(call.init.body); assert.deepEqual(body.p_subject_refs, [snapshot]); assert.equal('prompt' in body, false); assert.equal('content' in body, false);
});
test('reads only the authenticated tenant external-AI consent snapshot', async () => {
  let call;
  const repository = create(async (url, init) => {
    call = { url: String(url), init };
    return Response.json({ tenant: { status: 'granted', consentVersion: 'recruitos-external-ai-v1', grantedAt: '2026-11-29T00:00:00Z', withdrawnAt: null, updatedAt: '2026-11-29T00:00:00Z' }, candidate: null });
  });
  const result = await repository.readConsent({ actorId: actor });
  assert.equal(result.status, 'granted');
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_read_ai_processing_consent');
  const body = JSON.parse(call.init.body);
  assert.equal(body.p_tenant_id, tenant);
  assert.equal(body.p_actor_id, actor);
  assert.equal(body.p_subject_ref, null);
});

test('tenant consent mutation hashes evidence and request metadata and pins the actor', async () => {
  let call;
  const repository = create(async (url, init) => {
    call = { url: String(url), init };
    return Response.json({ allowed: true, duplicate: false, status: 'granted', consentVersion: 'recruitos-external-ai-v1', auditReference: reservation });
  });
  const result = await repository.setConsent({
    actorId: actor, action: 'grant', consentVersion: 'recruitos-external-ai-v1',
    evidenceRef: 'workspace-owner-ack:123e4567-e89b-42d3-a456-426614174000',
    idempotencyKey: 'consent:123e4567-e89b-42d3-a456-426614174000',
  });
  assert.equal(result.status, 'granted');
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_set_ai_processing_consent');
  const body = JSON.parse(call.init.body);
  assert.equal(body.p_tenant_id, tenant);
  assert.equal(body.p_actor_id, actor);
  assert.equal(body.p_scope, 'tenant');
  assert.equal(body.p_subject_ref, null);
  assert.equal(body.p_action, 'grant');
  assert.equal(body.p_evidence_ref, 'workspace-owner-ack:123e4567-e89b-42d3-a456-426614174000');
  assert.match(body.p_evidence_ref_hash, /^[0-9a-f]{64}$/);
  assert.match(body.p_request_hash, /^[0-9a-f]{64}$/);
  assert.equal('prompt' in body, false);
  assert.equal('content' in body, false);
});

test('tenant consent mutation rejects invalid actions and idempotency keys before RPC', async () => {
  let calls = 0;
  const repository = create(async () => { calls += 1; return Response.json({}); });
  await assert.rejects(repository.setConsent({
    actorId: actor, action: 'delete', consentVersion: 'v1',
    evidenceRef: 'owner-ack:123', idempotencyKey: 'consent:12345678',
  }));
  await assert.rejects(repository.setConsent({
    actorId: actor, action: 'grant', consentVersion: 'v1',
    evidenceRef: 'owner-ack:123', idempotencyKey: 'bad key',
  }));
  assert.equal(calls, 0);
});

test('reservation uses only the immutable snapshot identifier, not caller-supplied credit amounts', async () => {
  let call;
  const repository = create(async (url, init) => { call = { url: String(url), init }; return Response.json({ allowed: true, duplicate: false, status: 'reserved', reservationId: reservation, bucket: 'included', check: { limit: 50, used: 2, remaining: 47 } }); });
  const result = await repository.reserve({ month: '2026-11', task: 'cv', generationId: generation, snapshotId: snapshot, planId: 'free', planVersion: 'free:1', includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true, actorId: actor });
  assert.equal(result.allowed, true); assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_ai_credit_reserve_versioned');
  const body = JSON.parse(call.init.body); assert.equal(body.p_tenant_id, tenant); assert.equal(body.p_snapshot_id, snapshot); assert.equal(body.p_generation_id, generation);
  assert.equal('p_included_credits' in body, false); assert.equal('p_enforcement_enabled' in body, false);
});
test('settlement calls the versioned atomic RPC', async () => {
  let call; const repository = create(async (url, init) => { call = { url: String(url), init }; return Response.json({ allowed: true, duplicate: false, status: 'committed', entry: { id: reservation } }); });
  const result = await repository.settle({ generationId: generation, outcome: 'success' }); assert.equal(result.status, 'committed');
  assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_ai_credit_settle_versioned'); assert.equal(JSON.parse(call.init.body).p_tenant_id, tenant);
});
test('refund is tenant-bound and idempotency metadata is validated before RPC', async () => {
  let call; const repository = create(async (url, init) => { call = { url: String(url), init }; return Response.json({ allowed: true, duplicate: false, status: 'refunded', entry: { id: reservation } }); });
  const result = await repository.refund({ generationId: generation, actorId: actor, reason: 'Provider response was unusable.', idempotencyKey: 'refund:123e4567-e89b-42d3-a456-426614174000' });
  assert.equal(result.status, 'refunded'); assert.equal(call.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_ai_credit_refund'); assert.equal(JSON.parse(call.init.body).p_tenant_id, tenant);
});
test('RPC failures never echo response bodies or the service key', async () => {
  const repository = create(async () => new Response('sensitive-provider-body', { status: 500 }));
  await assert.rejects(repository.getAiCreditSnapshot({ actorId: actor, generationId: generation, month: '2026-11' }), (error) => { assert.doesNotMatch(error.message, /sensitive-provider-body|fake-service-role-secret/); return true; });
});
test('repository rejects invalid origins, tenant IDs and missing secrets', () => {
  const base = { serviceRoleKey: secret, tenantId: tenant, fetchImpl: async () => Response.json({}) };
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'http://example.supabase.co' }));
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'https://user:pass@example.supabase.co' }));
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'https://example.supabase.co', tenantId: 'bad' }));
  assert.throws(() => createAiCreditReservationRepository({ ...base, supabaseUrl: 'https://example.supabase.co', serviceRoleKey: '' }));
});

test('reads the tenant AI credit ledger with a bounded projection and camel-case mapping', async () => {
  let call;
  const repository = create(async (url, init) => {
    call = { url: String(url), init };
    return Response.json([{
      id: reservation, entry_type: 'usage', bucket: 'included', credits_delta: -1, month: '2026-11',
      task: 'cv', idempotency_key: 'ai-generation:' + generation, reference_id: generation,
      reason: 'Successful generation', actor_id: actor, created_at: '2026-11-29T00:00:00Z', expires_at: null,
    }]);
  });
  const rows = await repository.readLedger({ limit: 100 });
  assert.deepEqual(rows, [{
    id: reservation, type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11',
    task: 'cv', idempotencyKey: 'ai-generation:' + generation, referenceId: generation,
    reason: 'Successful generation', actorId: actor, createdAt: '2026-11-29T00:00:00Z',
  }]);
  assert.equal(new URL(call.url).pathname, '/rest/v1/ai_credit_ledger');
  assert.equal(new URL(call.url).searchParams.get('tenant_id'), 'eq.' + tenant);
  assert.equal(new URL(call.url).searchParams.get('limit'), '100');
  assert.equal(new URL(call.url).searchParams.get('order'), 'created_at.asc');
  assert.equal(call.init.headers.Authorization, 'Bearer ' + secret);
});

test('AI credit ledger read rejects invalid limits before network access', async () => {
  let called = false;
  const repository = create(async () => { called = true; return Response.json([]); });
  await assert.rejects(() => repository.readLedger({ limit: 0 }), /between 1 and 10,000/);
  await assert.rejects(() => repository.readLedger({ limit: 10_001 }), /between 1 and 10,000/);
  assert.equal(called, false);
});


test('admin AI credit adjustment uses the tenant-bound owner RPC and verifies the immutable ledger result', async () => {
  let call;
  const key = 'admin-adjustment:123e4567-e89b-42d3-a456-426614174003';
  const row = {
    id: reservation, tenant_id: tenant, entry_type: 'admin_adjustment', bucket: 'admin',
    credits_delta: 25, month: '2026-11', idempotency_key: key,
    reason: 'Verified billing correction', actor_id: actor, created_at: '2026-11-30T00:00:00Z',
  };
  const repository = create(async (url, init) => {
    call = { url: String(url), init };
    return Response.json({ duplicate: false, entry: row });
  });
  const result = await repository.adjustLedger({
    creditsDelta: 25, reason: 'Verified billing correction', actorId: actor, idempotencyKey: key,
  });
  assert.equal(new URL(call.url).pathname, '/rest/v1/rpc/recruitos_ai_credit_adjust_as_owner');
  assert.deepEqual(JSON.parse(call.init.body), {
    p_tenant_id: tenant, p_credits_delta: 25, p_reason: 'Verified billing correction',
    p_actor_id: actor, p_idempotency_key: key,
  });
  assert.equal(result.duplicate, false);
  assert.equal(result.entry.creditsDelta, 25);
  assert.equal(result.entry.actorId, actor);
});

test('admin AI credit adjustment rejects an idempotency key reused with different ledger content', async () => {
  const key = 'admin-adjustment:123e4567-e89b-42d3-a456-426614174003';
  const repository = create(async () => Response.json({ duplicate: true, entry: {
    id: reservation, tenant_id: tenant, entry_type: 'admin_adjustment', bucket: 'admin',
    credits_delta: 24, month: '2026-11', idempotency_key: key,
    reason: 'Different correction', actor_id: actor, created_at: '2026-11-30T00:00:00Z',
  } }));
  await assert.rejects(repository.adjustLedger({
    creditsDelta: 25, reason: 'Verified billing correction', actorId: actor, idempotencyKey: key,
  }), (error) => error.status === 409);
});

test('admin AI credit adjustment validates inputs before making an RPC call', async () => {
  let called = false;
  const repository = create(async () => { called = true; return Response.json({}); });
  await assert.rejects(repository.adjustLedger({
    creditsDelta: 0, reason: 'No change', actorId: actor, idempotencyKey: 'adjustment-key-123',
  }));
  await assert.rejects(repository.adjustLedger({
    creditsDelta: 1, reason: 'Bad', actorId: actor, idempotencyKey: 'adjustment-key-123',
  }));
  assert.equal(called, false);
});
