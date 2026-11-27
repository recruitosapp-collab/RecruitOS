import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiEntitlementRepository, createAiConsentRepository, createAiBillingRepository } from './aiEntitlementConsentRepository.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const secret = 'server-only-fake-key';
const snapshot = {
  source: 'durable', snapshotId: '123e4567-e89b-42d3-a456-426614174000',
  planId: 'free', planVersion: '2026-11-v1', includedCredits: 50,
  priorUsageCredits: 0, enforcementEnabled: false, effectiveAt: '2026-11-27T00:00:00Z',
};
function setup(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json(await handler(new URL(url), init));
  };
  return { calls, fetchImpl };
}

test('entitlement snapshot RPC is tenant-bound and returns only durable versioned data', async () => {
  const h = setup((url, init) => {
    assert.equal(url.pathname, '/rest/v1/rpc/recruitos_get_ai_entitlement_snapshot');
    assert.equal(JSON.parse(init.body).p_tenant_id, tenantId);
    return snapshot;
  });
  const repo = createAiEntitlementRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId, fetchImpl: h.fetchImpl });
  const result = await repo.getAiCreditSnapshot({ month: '2026-11' });
  assert.equal(result.snapshotId, snapshot.snapshotId);
  assert.equal(result.source, 'durable');
  assert.equal(h.calls[0].init.headers.apikey, secret);
  assert.equal(JSON.stringify(h.calls[0].init.body).includes(secret), false);
});

test('consent authorization sends opaque references only and requires an audit reference', async () => {
  const subjectRef = 'a1b2c3d4-e5f6-4789-8abc-123456789012';
  const h = setup((url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(url.pathname, '/rest/v1/rpc/recruitos_authorize_external_ai_processing');
    assert.deepEqual(body.p_subject_refs, [subjectRef]);
    assert.equal('prompt' in body, false);
    assert.equal('document' in body, false);
    return { allowed: true, auditReference: 'audit-1' };
  });
  const repo = createAiConsentRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId, fetchImpl: h.fetchImpl });
  const result = await repo.authorizeAndAudit({ actorId: 'owner-1', generationId: '123e4567-e89b-42d3-a456-426614174000', task: 'cv', provider: 'gemini', purpose: 'external_ai_processing', subjectRefs: [subjectRef] });
  assert.equal(result.allowed, true);
  assert.equal(result.auditReference, 'audit-1');
});

test('consent authorization fails closed on an invalid RPC response', async () => {
  const h = setup(() => ({ allowed: true }));
  const repo = createAiConsentRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId, fetchImpl: h.fetchImpl });
  await assert.rejects(repo.authorizeAndAudit({ actorId: 'owner-1', generationId: '123e4567-e89b-42d3-a456-426614174000', task: 'cv', provider: 'gemini', purpose: 'external_ai_processing', subjectRefs: [] }));
});

test('AI ledger repository exposes only tenant-bound RPC reads', async () => {
  const h = setup((url, init) => {
    assert.equal(url.pathname, '/rest/v1/rpc/recruitos_list_ai_credit_ledger');
    assert.equal(JSON.parse(init.body).p_tenant_id, tenantId);
    return { entries: [], totalEntries: 0, summary: { usageByMonth: {} } };
  });
  const repo = createAiBillingRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId, fetchImpl: h.fetchImpl });
  const result = await repo.listLedger({ limit: 25 });
  assert.equal(result.entries.length, 0);
});

test('AI generation refund uses a tenant-bound compensating RPC with a deterministic key', async () => {
  const generationId = '123e4567-e89b-42d3-a456-426614174000';
  const h = setup((url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(url.pathname, '/rest/v1/rpc/recruitos_ai_credit_refund_generation');
    assert.equal(body.p_tenant_id, tenantId);
    assert.equal(body.p_generation_id, generationId);
    assert.equal(body.p_idempotency_key, 'ai-generation-refund:' + generationId);
    return { allowed: true, duplicate: false, entry: { id: 'refund-entry', entry_type: 'refund', credits_delta: 1 } };
  });
  const repo = createAiBillingRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: secret, tenantId, fetchImpl: h.fetchImpl });
  const result = await repo.refundGeneration({ generationId, actorId: 'owner-1', reason: 'Approved credit correction' });
  assert.equal(result.allowed, true);
  assert.equal(result.entry.entry_type, 'refund');
});
