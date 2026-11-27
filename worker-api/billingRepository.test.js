import test from 'node:test';
import assert from 'node:assert/strict';
import { createBillingRepository } from './billingRepository.js';

const tenantA = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const tenantB = 'a1c5e3d0-5b2a-4d4e-8f10-112233445566';
const actorId = '123e4567-e89b-42d3-a456-426614174000';
const planVersionId = '223e4567-e89b-42d3-a456-426614174000';
const snapshotId = '323e4567-e89b-42d3-a456-426614174000';
const secret = 'fake-service-role-secret-not-real';

function harness(response = {}) {
  const calls = [];
  const repository = createBillingRepository({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: secret,
    tenantId: tenantA,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init, body: JSON.parse(init.body) });
      return Response.json(response);
    },
  });
  return { repository, calls };
}

test('billing snapshot RPC is tenant-bound and never accepts a request tenant override', async () => {
  const { repository, calls } = harness({ source: 'durable', available: false });
  const result = await repository.getSnapshot({ actorId, tenantId: tenantB });
  assert.equal(result.source, 'durable');
  assert.equal(calls[0].url, 'https://example.supabase.co/rest/v1/rpc/recruitos_get_billing_snapshot_v1');
  assert.equal(calls[0].body.p_tenant_id, tenantA);
  assert.equal(calls[0].body.tenantId, undefined);
  assert.equal(calls[0].init.headers.apikey, secret);
});

test('AI entitlement snapshot validates plan and snapshot UUIDs and binds tenant', async () => {
  const { repository, calls } = harness({
    source: 'durable', snapshotId, planVersionId, planVersion: '1',
    includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true,
  });
  const result = await repository.getAiCreditSnapshot({ actorId, month: '2026-11', prompt: 'must-not-send' });
  assert.equal(result.snapshotId, snapshotId);
  assert.equal(calls[0].body.p_tenant_id, tenantA);
  assert.equal(calls[0].body.p_month, '2026-11');
  assert.equal(JSON.stringify(calls[0].body).includes('must-not-send'), false);
});

test('AI processing authorization sends only opaque subject references and metadata', async () => {
  const { repository, calls } = harness({ allowed: false, auditReference: 'audit-opaque', reason: 'AI_PROCESSING_CONSENT_REQUIRED' });
  const result = await repository.authorizeAndAudit({
    actorId, generationId: 'generation-1', task: 'cv', provider: 'gemini',
    purpose: 'external_ai_processing', subjectRefs: [planVersionId],
    prompt: 'never-send-this',
  });
  assert.equal(result.allowed, false);
  assert.equal(calls[0].body.p_tenant_id, tenantA);
  assert.deepEqual(calls[0].body.p_subject_refs, [planVersionId]);
  assert.equal(JSON.stringify(calls[0].body).includes('never-send-this'), false);
});

test('Cashfree webhook RPC intentionally omits tenant identity and requires verified digest', async () => {
  const { repository, calls } = harness({ applied: true, duplicate: false });
  await repository.applyCashfreeWebhook({
    eventKey: 'provider-event-1', eventType: 'PAYMENT_SUCCESS', orderId: 'rc_0123456789abcdef0123456789abcdef',
    paymentStatus: 'SUCCESS', paymentReference: 'payment-1', amountPaise: 176900,
    currency: 'INR', payloadSha256: 'a'.repeat(64), signatureVerified: true,
  });
  assert.equal(calls[0].url.endsWith('/recruitos_cashfree_webhook_apply_v1'), true);
  assert.equal('p_tenant_id' in calls[0].body, false);
  assert.equal(calls[0].body.p_signature_verified, true);
});

test('AI credit refund and admin adjustment use distinct durable RPCs', async () => {
  const { repository, calls } = harness({ duplicate: false });
  await repository.refundAiCredit({ actorId, generationId: 'generation-1', credits: 1, reason: 'Provider timeout', idempotencyKey: 'refund-key' });
  await repository.adjustAiCredit({ actorId, creditsDelta: 5, reason: 'Approved correction', idempotencyKey: 'adjust-key' });
  assert.equal(calls[0].url.endsWith('/recruitos_ai_credit_refund_v1'), true);
  assert.equal(calls[1].url.endsWith('/recruitos_ai_credit_adjust_v1'), true);
  assert.equal(calls[0].body.p_tenant_id, tenantA);
  assert.equal(calls[1].body.p_tenant_id, tenantA);
});

test('repository rejects invalid tenant, origin and unbounded inputs before network access', async () => {
  let calls = 0;
  const base = { serviceRoleKey: secret, tenantId: tenantA, fetchImpl: async () => { calls++; return Response.json({}); } };
  assert.throws(() => createBillingRepository({ ...base, supabaseUrl: 'http://example.supabase.co' }));
  assert.throws(() => createBillingRepository({ ...base, supabaseUrl: 'https://example.supabase.co', tenantId: 'bad' }));
  const { repository } = harness({});
  await assert.rejects(repository.getAiCreditSnapshot({ actorId, month: '2026-13' }));
  await assert.rejects(repository.authorizeAndAudit({ actorId, generationId: 'g', task: 'cv', provider: 'gemini', purpose: 'external_ai_processing', subjectRefs: ['bad'] }));
  assert.equal(calls, 0);
});


test('tenantless webhook repository can apply verified events but refuses tenant-scoped reads', async () => {
  const calls = [];
  const repository = createBillingRepository({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: secret,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      return Response.json({ applied: true });
    },
  });
  await repository.applyCashfreeWebhook({
    eventKey: 'event-tenantless', eventType: 'PAYMENT_SUCCESS',
    orderId: 'rc_0123456789abcdef0123456789abcdef', paymentStatus: 'SUCCESS',
    paymentReference: 'payment-1', amountPaise: 176900, currency: 'INR',
    payloadSha256: 'b'.repeat(64), signatureVerified: true,
  });
  await assert.rejects(repository.getSnapshot({ actorId }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.p_tenant_id, undefined);
});
