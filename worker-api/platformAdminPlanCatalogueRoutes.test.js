import test from 'node:test';
import assert from 'node:assert/strict';

import { handlePlatformAdminRoute } from './platformAdminRoutes.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const actor = { id: '11111111-1111-4111-8111-111111111111', email: 'platform-admin@example.test', active: true };
const versionId = '22222222-2222-4222-8222-222222222222';
const approvalId = '33333333-3333-4333-8333-333333333333';

function makeRequest(path, method = 'GET', body, origin = 'https://recruitos.example', cookie = 'recruitos_session=valid-token') {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return new Request('https://recruitos.example' + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function harness({ admin = true, repositoryOverrides = {}, session = { userId: actor.id, expiresAt: Date.parse('2030-01-01T00:00:00.000Z') } } = {}) {
  const calls = { list: [], save: [], validate: [], publish: [], adminChecks: [] };
  const repository = {
    async isPlatformAdmin(email) { calls.adminChecks.push(email); return admin; },
    async listPlanCatalogue(input) { calls.list.push(input); return { plans: [], versions: [], businessOwnerApprovalProvisioned: false }; },
    async savePlanVersionDraft(input) { calls.save.push(input); return { version: { id: versionId, status: 'draft', draft_revision: 1 }, duplicate: false }; },
    async validatePlanVersion(input) { calls.validate.push(input); return { versionId, valid: true, issues: [], approvalRequired: true, approvalAvailable: false, approval: null, approvalTerms: {} }; },
    async publishPlanVersion(input) { calls.publish.push(input); return { version: { id: versionId, status: 'published' }, duplicate: false }; },
    ...repositoryOverrides,
  };
  return {
    calls,
    repository,
    sessions: { async get(token) { assert.equal(token, 'valid-token'); return session; }, async revoke() {} },
    stores: { async readStore(key) { assert.equal(key, 'users'); return [actor]; } },
  };
}

test('plan catalogue routes are reserved, exact-path and method constrained', () => {
  const cases = [
    ['/api/platform-admin/plan-catalogue', 'GET'],
    ['/api/platform-admin/plan-catalogue/drafts', 'POST'],
    ['/api/platform-admin/plan-catalogue/versions/' + versionId, 'PATCH'],
    ['/api/platform-admin/plan-catalogue/versions/' + versionId + '/validate', 'POST'],
    ['/api/platform-admin/plan-catalogue/versions/' + versionId + '/publish', 'POST'],
  ];
  for (const [pathname, method] of cases) {
    const enabled = resolveEnabledRouteConfig({
      pathname, method, isPreview: true,
      env: { RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true' },
    });
    assert.equal(enabled.group, 'platform-admin');
    assert.equal(enabled.methodAllowed, true);
    const reserved = resolveEnabledRouteConfig({ pathname, method, isPreview: true, env: {} });
    assert.equal(reserved.group, 'platform-admin');
    assert.equal(reserved.enabled, false);
    assert.equal(reserved.pathSupported, true);
  }
  const unsupported = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/plan-catalogue/versions/' + versionId + '/publish/extra',
    method: 'POST', isPreview: true,
    env: { RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true' },
  });
  assert.equal(unsupported.group, 'platform-admin');
  assert.equal(unsupported.pathSupported, false);
});

test('global plan catalogue requires a session and active platform-admin registry entry', async () => {
  const noSession = harness({ session: null });
  const denied = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue', 'GET', undefined, null, ''), noSession);
  assert.equal(denied.status, 401);
  assert.equal(noSession.calls.adminChecks.length, 0);

  const nonAdmin = harness({ admin: false });
  const forbidden = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue'), nonAdmin);
  assert.equal(forbidden.status, 403);
  assert.equal(nonAdmin.calls.list.length, 0);
});

test('platform admin can read the global catalogue through the repository projection', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue'), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    catalogue: { plans: [], versions: [], businessOwnerApprovalProvisioned: false },
  });
  assert.deepEqual(h.calls.list, [{ actorEmail: actor.email }]);
});

test('draft creation requires same-origin POST and forwards only the authenticated actor', async () => {
  const noOrigin = harness();
  const blocked = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/drafts', 'POST', { planId: 'starter' }, null), noOrigin);
  assert.equal(blocked.status, 403);
  assert.equal(noOrigin.calls.save.length, 0);

  const h = harness();
  const response = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/drafts', 'POST', {
    planId: 'starter', displayName: 'Starter', monthlyPricePaise: 0, annualPricePaise: null,
    includedAiCredits: 100, enforcementEnabled: true, trialDays: 0,
    entitlements: { features: {}, limits: {} }, effectiveAt: null,
    isPublic: false, signupEnabled: false, reason: 'Draft for review',
    idempotencyKey: '44444444-4444-4444-8444-444444444444',
  }), h);
  assert.equal(response.status, 200);
  assert.equal(h.calls.save[0].actorEmail, actor.email);
  assert.equal(h.calls.save[0].planVersionId, null);
  assert.equal(h.calls.save[0].planId, 'starter');
});

test('draft update requires a path-bound version and expected revision', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/versions/' + versionId, 'PATCH', {
    planId: 'starter', displayName: 'Starter revised', monthlyPricePaise: 10000, annualPricePaise: null,
    includedAiCredits: 100, enforcementEnabled: true, trialDays: 0,
    entitlements: { features: {}, limits: {} }, effectiveAt: null,
    isPublic: false, signupEnabled: false, reason: 'Revise draft', expectedRevision: 2,
    idempotencyKey: '55555555-5555-4555-8555-555555555555',
  }), h);
  assert.equal(response.status, 200);
  assert.equal(h.calls.save[0].planVersionId, versionId);
  assert.equal(h.calls.save[0].expectedRevision, 2);
});

test('validation is read-only and returns the database approval gate', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/versions/' + versionId + '/validate', 'POST', {}), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).validation.approvalAvailable, false);
  assert.deepEqual(h.calls.validate, [{ actorEmail: actor.email, planVersionId: versionId }]);
});

test('publication rejects a missing approval record before repository access', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/versions/' + versionId + '/publish', 'POST', {
    reason: 'Publish after approval', idempotencyKey: '66666666-6666-4666-8666-666666666666',
  }), h);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'BUSINESS_OWNER_APPROVAL_REQUIRED');
  assert.equal(h.calls.publish.length, 0);
});

test('publication passes the matching approval record and actor from the session', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/versions/' + versionId + '/publish', 'POST', {
    approvalRecordId: approvalId, reason: 'Publish approved terms',
    idempotencyKey: '77777777-7777-4777-8777-777777777777',
  }), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.calls.publish, [{
    actorEmail: actor.email,
    planVersionId: versionId,
    approvalRecordId: approvalId,
    reason: 'Publish approved terms',
    idempotencyKey: '77777777-7777-4777-8777-777777777777',
  }]);
});

test('unsupported methods and client-supplied actor fields are rejected', async () => {
  const wrongMethod = harness();
  const methodResponse = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue', 'POST', {}), wrongMethod);
  assert.equal(methodResponse.status, 405);
  assert.equal(wrongMethod.calls.list.length, 0);

  const extra = harness();
  const extraResponse = await handlePlatformAdminRoute(makeRequest('/api/platform-admin/plan-catalogue/drafts', 'POST', {
    planId: 'starter', actorEmail: 'attacker@example.test',
  }), extra);
  assert.equal(extraResponse.status, 400);
  assert.equal(extra.calls.save.length, 0);
});
