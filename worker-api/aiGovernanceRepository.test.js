import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiGovernanceRepository } from './aiGovernanceRepository.js';

const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const actor = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const generation = '123e4567-e89b-42d3-a456-426614174000';
const candidate = '223e4567-e89b-42d3-a456-426614174001';
const secret = 'fake-service-role-secret-not-real';
const snapshot = {
  ready: true, source: 'durable', snapshotId: '323e4567-e89b-42d3-a456-426614174002',
  planId: 'free', planVersion: 1, includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true,
};

function repository(fetchImpl) {
  return createAiGovernanceRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: tenant, fetchImpl });
}

test('reads only a durable tenant-bound plan-versioned AI snapshot', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url: String(url), init };
    return Response.json(snapshot);
  });
  const result = await repo.getAiCreditSnapshot({ month: '2026-11' });
  assert.equal(result.source, 'durable');
  assert.equal(result.planVersion, '1');
  assert.equal(captured.url, 'https://example.supabase.co/rest/v1/rpc/recruitos_billing_get_ai_credit_snapshot');
  assert.deepEqual(JSON.parse(captured.init.body), { p_tenant_id: tenant, p_month: '2026-11' });
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + secret);
});

test('rejects legacy or malformed entitlement snapshots', async () => {
  const repo = repository(async () => Response.json({ ...snapshot, source: 'settings-json' }));
  await assert.rejects(repo.getAiCreditSnapshot({ month: '2026-11' }));
});

test('rejects invalid months before network access', async () => {
  let calls = 0;
  const repo = repository(async () => { calls++; return Response.json(snapshot); });
  await assert.rejects(repo.getAiCreditSnapshot({ month: '2026-13' }));
  assert.equal(calls, 0);
});

test('authorizes and audits external AI processing using opaque subject references only', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url: String(url), init };
    return Response.json({ allowed: true, auditReference: '423e4567-e89b-42d3-a456-426614174003' });
  });
  const result = await repo.authorizeAndAudit({
    actorId: actor, generationId: generation, task: 'cv', provider: 'gemini',
    purpose: 'external_ai_processing', subjectRefs: [candidate],
  });
  assert.equal(result.allowed, true);
  assert.equal(captured.url.endsWith('/recruitos_authorize_external_ai_processing'), true);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: tenant, p_actor_id: actor, p_generation_id: generation,
    p_task: 'cv', p_provider: 'gemini', p_purpose: 'external_ai_processing',
    p_subject_refs: [candidate],
  });
  assert.equal(JSON.stringify(captured.init.body).includes(secret), false);
});

test('consent denial is returned without converting it to authorization', async () => {
  const repo = repository(async () => Response.json({ allowed: false, reason: 'CONSENT_MISSING_OR_WITHDRAWN' }));
  assert.deepEqual(await repo.authorizeAndAudit({
    actorId: actor, generationId: generation, task: 'jd', provider: 'gemini',
    purpose: 'external_ai_processing', subjectRefs: [],
  }), { allowed: false, reason: 'CONSENT_MISSING_OR_WITHDRAWN' });
});

test('rejects invalid or duplicate subject references before network access', async () => {
  let calls = 0;
  const repo = repository(async () => { calls++; return Response.json({ allowed: true, auditReference: generation }); });
  await assert.rejects(repo.authorizeAndAudit({
    actorId: actor, generationId: generation, task: 'cv', provider: 'gemini',
    purpose: 'external_ai_processing', subjectRefs: [candidate, candidate],
  }));
  assert.equal(calls, 0);
});

test('rejects malformed consent audit references', async () => {
  const repo = repository(async () => Response.json({ allowed: true, auditReference: 'not-a-uuid' }));
  await assert.rejects(repo.authorizeAndAudit({
    actorId: actor, generationId: generation, task: 'jd', provider: 'gemini',
    purpose: 'external_ai_processing', subjectRefs: [],
  }));
});

test('does not echo RPC response bodies or service credentials on failure', async () => {
  const repo = repository(async () => new Response('sensitive provider response ' + secret, { status: 500 }));
  await assert.rejects(repo.getAiCreditSnapshot({ month: '2026-11' }), (error) => {
    assert.doesNotMatch(error.message, /sensitive|fake-service-role/);
    return true;
  });
});

test('rejects malformed Supabase origins and tenant IDs', () => {
  assert.throws(() => createAiGovernanceRepository({ supabaseUrl: 'http://example.supabase.co', serviceRoleKey: secret, tenantId: tenant }));
  assert.throws(() => createAiGovernanceRepository({ supabaseUrl: 'https://user:pass@example.supabase.co', serviceRoleKey: secret, tenantId: tenant }));
  assert.throws(() => createAiGovernanceRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId: 'not-a-tenant' }));
});
