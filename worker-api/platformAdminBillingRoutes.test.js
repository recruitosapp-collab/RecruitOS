import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlatformAdminRepository } from './platformAdminRepository.js';
import { handlePlatformAdminRoute } from './platformAdminRoutes.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';
const auditEventId = '33333333-3333-4333-8333-333333333333';
const token = 'worker-session-token-abcdefghijklmnopqrstuvwxyz';
const fixedNow = Date.parse('2026-11-30T00:00:00.000Z');
const actor = { id: actorId, name: 'Platform Admin', email: 'admin@example.test', active: true, isOwner: false };

function request(path, method = 'GET', body, origin = 'https://recruitos.test') {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      ...(origin ? { Origin: origin } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function routeHarness({ admin = true, repositoryOverrides = {} } = {}) {
  const calls = { plan: [], trial: [] };
  const repository = {
    async isPlatformAdmin(email) { assert.equal(email, actor.email); return admin; },
    async updateWorkspacePlan(input) {
      calls.plan.push(input);
      if (repositoryOverrides.updateWorkspacePlan) return repositoryOverrides.updateWorkspacePlan(input);
      return { result: { planId: input.planId, subscriptionStatus: input.planId === 'free' ? 'free' : 'active', updatedAt: '2026-11-30T00:00:00.000Z' }, auditEventId };
    },
    async manageWorkspaceTrial(input) {
      calls.trial.push(input);
      if (repositoryOverrides.manageWorkspaceTrial) return repositoryOverrides.manageWorkspaceTrial(input);
      return { result: { action: input.action, trialEndsAt: '2026-12-07T00:00:00.000Z', status: input.action === 'extend' ? 'trialing' : 'free', updatedAt: '2026-11-30T00:00:00.000Z' }, auditEventId };
    },
  };
  const sessions = {
    async get(value) { assert.equal(value, token); return { userId: actorId, expiresAt: fixedNow + 60_000 }; },
    async revoke() {},
  };
  const stores = { async readStore(key) { assert.equal(key, 'users'); return [actor]; } };
  return { calls, repository, sessions, stores, now: () => fixedNow };
}

test('platform-admin plan and trial routes are registered as PATCH-only method/path combinations', () => {
  for (const suffix of ['plan', 'trial']) {
    const path = '/api/platform-admin/workspaces/' + tenantId + '/' + suffix;
    const enabled = resolveEnabledRouteConfig({
      pathname: path, method: 'PATCH', isPreview: true,
      env: { RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true' },
    });
    assert.equal(enabled.group, 'platform-admin');
    assert.equal(enabled.methodAllowed, true);
    const wrongMethod = resolveEnabledRouteConfig({
      pathname: path, method: 'GET', isPreview: true,
      env: { RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true' },
    });
    assert.equal(wrongMethod.pathSupported, true);
    assert.equal(wrongMethod.methodAllowed, false);
  }
});

test('platform plan mutation derives the actor from the active session and returns the Node-compatible result', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/plan', 'PATCH', {
    planId: 'growth', reason: 'Approved plan change',
  }), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    result: { planId: 'growth', subscriptionStatus: 'active', updatedAt: '2026-11-30T00:00:00.000Z' },
  });
  assert.deepEqual(h.calls.plan, [{
    targetTenantId: tenantId, actorEmail: actor.email, planId: 'growth', reason: 'Approved plan change',
  }]);
});

test('platform trial extension uses the authenticated platform-admin identity', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/trial', 'PATCH', {
    action: 'extend', days: 7, reason: 'Approved trial extension',
  }), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).result.status, 'trialing');
  assert.deepEqual(h.calls.trial, [{
    targetTenantId: tenantId, actorEmail: actor.email, action: 'extend', days: 7, reason: 'Approved trial extension',
  }]);
});

test('platform trial end rejects client-supplied actor identity', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/trial', 'PATCH', {
    action: 'end', reason: 'End trial after review', actorEmail: 'attacker@example.test',
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.calls.trial.length, 0);
});

test('non-admins and cross-origin callers cannot mutate plan or trial', async () => {
  const denied = routeHarness({ admin: false });
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/plan', 'PATCH', {
    planId: 'growth', reason: 'Approved plan change',
  }), denied);
  assert.equal(response.status, 403);
  assert.equal(denied.calls.plan.length, 0);

  const crossOrigin = routeHarness();
  const cross = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/trial', 'PATCH', {
    action: 'end', reason: 'End trial after review',
  }, 'https://attacker.example'), crossOrigin);
  assert.equal(cross.status, 403);
  assert.equal(crossOrigin.calls.trial.length, 0);
});

test('plan and trial mutations require Origin and reject unsupported fields before repository access', async () => {
  const noOrigin = routeHarness();
  const noOriginResponse = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/plan', 'PATCH', {
    planId: 'growth', reason: 'Approved plan change',
  }, ''), noOrigin);
  assert.equal(noOriginResponse.status, 403);
  assert.equal(noOrigin.calls.plan.length, 0);

  const extra = routeHarness();
  const extraResponse = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/plan', 'PATCH', {
    planId: 'growth', reason: 'Approved plan change', actorEmail: actor.email,
  }), extra);
  assert.equal(extraResponse.status, 400);
  assert.equal(extra.calls.plan.length, 0);
});

test('repository uses one platform-admin-authorized atomic RPC for plan and trial mutations', async () => {
  const calls = [];
  const responses = [
    { result: { planId: 'growth', subscriptionStatus: 'active', updatedAt: '2026-11-30T00:00:00.000Z' }, auditEventId },
    { result: { action: 'extend', trialEndsAt: '2026-12-07T00:00:00.000Z', status: 'trialing', updatedAt: '2026-11-30T00:00:00.000Z' }, auditEventId },
  ];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-preview.supabase.co',
    serviceRoleKey: 'server-only-test-key',
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: new URL(url), init });
      return Response.json(responses.shift());
    },
  });
  const plan = await repository.updateWorkspacePlan({
    targetTenantId: tenantId, actorEmail: actor.email, planId: 'growth', reason: 'Approved plan change',
  });
  const trial = await repository.manageWorkspaceTrial({
    targetTenantId: tenantId, actorEmail: actor.email, action: 'extend', days: 7, reason: 'Approved trial extension',
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.pathname, '/rest/v1/rpc/recruitos_platform_admin_update_workspace_subscription');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    p_actor_email: actor.email, p_target_tenant_id: tenantId, p_action: 'set_plan',
    p_plan_id: 'growth', p_trial_days: null, p_reason: 'Approved plan change',
  });
  assert.equal(JSON.parse(calls[1].init.body).p_action, 'extend_trial');
  assert.equal(JSON.parse(calls[1].init.body).p_trial_days, 7);
  assert.equal(plan.auditEventId, auditEventId);
  assert.equal(trial.result.status, 'trialing');
});

test('repository rejects invalid plan/trial inputs before any database request', async () => {
  let calls = 0;
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-preview.supabase.co',
    serviceRoleKey: 'server-only-test-key',
    tenantId,
    fetchImpl: async () => { calls += 1; return Response.json({}); },
  });
  await assert.rejects(repository.updateWorkspacePlan({
    targetTenantId: tenantId, actorEmail: actor.email, planId: 'unknown', reason: 'Valid reason',
  }), /valid RecruitOS plan/);
  await assert.rejects(repository.manageWorkspaceTrial({
    targetTenantId: tenantId, actorEmail: actor.email, action: 'extend', days: 31, reason: 'Valid reason',
  }), /1 to 30 days/);
  assert.equal(calls, 0);
});

test('repository preserves authorization failures from the atomic RPC without exposing response bodies', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-preview.supabase.co',
    serviceRoleKey: 'server-only-test-key',
    tenantId,
    fetchImpl: async () => new Response('private database detail', { status: 403 }),
  });
  await assert.rejects(repository.updateWorkspacePlan({
    targetTenantId: tenantId, actorEmail: actor.email, planId: 'growth', reason: 'Approved plan change',
  }), (error) => error.status === 403 && !error.message.includes('private database detail'));
});
