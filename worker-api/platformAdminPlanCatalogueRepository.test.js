import test from 'node:test';
import assert from 'node:assert/strict';

import { createPlatformAdminRepository } from './platformAdminRepository.js';

const config = { supabaseUrl: 'https://recruitos-test.supabase.co', serviceRoleKey: 'server-only-test-key' };
const actorEmail = 'platform-admin@example.test';
const versionId = '22222222-2222-4222-8222-222222222222';
const approvalId = '33333333-3333-4333-8333-333333333333';
const idempotencyKey = '44444444-4444-4444-8444-444444444444';

test('global plan catalogue read uses the actor-authorized RPC projection', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ plans: [], versions: [], businessOwnerApprovalProvisioned: false });
    },
  });
  const result = await repository.listPlanCatalogue({ actorEmail });
  assert.deepEqual(result, { plans: [], versions: [], businessOwnerApprovalProvisioned: false });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_platform_admin_list_plan_catalogue');
  assert.deepEqual(JSON.parse(captured.init.body), { p_actor_email: actorEmail });
});

test('plan draft save binds the authenticated actor, immutable version target and idempotency key', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ version: { id: versionId, status: 'draft', draft_revision: 1 }, duplicate: false });
    },
  });
  await repository.savePlanVersionDraft({
    actorEmail, planId: 'starter', displayName: 'Starter',
    monthlyPricePaise: 14900, annualPricePaise: null, includedAiCredits: 100,
    enforcementEnabled: true, trialDays: 7, entitlements: { features: {}, limits: {} },
    effectiveAt: null, isPublic: false, signupEnabled: false,
    reason: 'Draft for review', idempotencyKey,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_platform_admin_save_plan_version_draft');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.p_actor_email, actorEmail);
  assert.equal(body.p_plan_id, 'starter');
  assert.equal(body.p_monthly_price_paise, 14900);
  assert.equal(body.p_plan_version_id, null);
  assert.equal(body.p_idempotency_key, idempotencyKey);
});

test('plan draft repository rejects invalid values before a database request', async () => {
  let called = false;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({}); },
  });
  await assert.rejects(() => repository.savePlanVersionDraft({
    actorEmail, planId: 'starter!', displayName: 'Starter',
    monthlyPricePaise: 100, annualPricePaise: null, includedAiCredits: 100,
    enforcementEnabled: true, trialDays: 0, entitlements: { features: {}, limits: {} },
    isPublic: false, signupEnabled: false, reason: 'Draft reason', idempotencyKey,
  }), /Invalid plan ID/);
  assert.equal(called, false);
});

test('plan validation uses the version-bound database RPC and validates the result contract', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({
        versionId, valid: true, issues: [], approvalRequired: true,
        approvalAvailable: false, approval: null, approvalTerms: {},
      });
    },
  });
  const result = await repository.validatePlanVersion({ actorEmail, planVersionId: versionId });
  assert.equal(result.valid, true);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_platform_admin_validate_plan_version');
  assert.deepEqual(JSON.parse(captured.init.body), { p_actor_email: actorEmail, p_plan_version_id: versionId });
});

test('publish requires a version and a separate approval record', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ version: { id: versionId, status: 'published' }, approvalRecordId: approvalId, duplicate: false });
    },
  });
  await repository.publishPlanVersion({
    actorEmail, planVersionId: versionId, approvalRecordId: approvalId,
    reason: 'Publish approved terms', idempotencyKey,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_platform_admin_publish_plan_version');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_actor_email: actorEmail, p_plan_version_id: versionId, p_approval_record_id: approvalId,
    p_reason: 'Publish approved terms', p_idempotency_key: idempotencyKey,
  });
});

test('business-owner approval mismatch maps to a conflict and does not expose provider details', async () => {
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async () => Response.json({ code: '23514', message: 'approval mismatch internal detail' }, { status: 400 }),
  });
  await assert.rejects(
    () => repository.publishPlanVersion({ actorEmail, planVersionId: versionId, approvalRecordId: approvalId, reason: 'Publish approved terms', idempotencyKey }),
    (error) => error.status === 409 && error.code === '23514' && !error.message.includes('internal detail'),
  );
});
