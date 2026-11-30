import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlatformAdminRepository } from './platformAdminRepository.js';

const config = { supabaseUrl: 'https://recruitos-test.supabase.co', serviceRoleKey: 'server-only-test-key' };

test('looks up a normalized platform-admin email with the service role', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json([{ email: 'owner@example.test', status: 'active' }]);
    },
  });
  assert.equal(await repository.isPlatformAdmin(' OWNER@EXAMPLE.TEST '), true);
  assert.equal(captured.url.pathname, '/rest/v1/platform_admins');
  assert.equal(captured.url.searchParams.get('select'), 'email,status');
  assert.equal(captured.url.searchParams.get('email'), 'eq.owner@example.test');
  assert.equal(captured.url.searchParams.get('limit'), '2');
  assert.equal(captured.init.headers.Authorization, 'Bearer server-only-test-key');
});

test('inactive and mismatched registry rows never authorize a platform admin', async () => {
  const inactive = createPlatformAdminRepository({ ...config, fetchImpl: async () => Response.json([{ email: 'owner@example.test', status: 'suspended' }]) });
  const mismatch = createPlatformAdminRepository({ ...config, fetchImpl: async () => Response.json([{ email: 'other@example.test', status: 'active' }]) });
  assert.equal(await inactive.isPlatformAdmin('owner@example.test'), false);
  assert.equal(await mismatch.isPlatformAdmin('owner@example.test'), false);
});

test('invalid emails do not cause a Supabase request', async () => {
  let called = false;
  const repository = createPlatformAdminRepository({ ...config, fetchImpl: async () => { called = true; return Response.json([]); } });
  assert.equal(await repository.isPlatformAdmin('not-an-email'), false);
  assert.equal(called, false);
});

test('malformed or duplicate registry results fail closed', async () => {
  const malformed = createPlatformAdminRepository({ ...config, fetchImpl: async () => Response.json({ email: 'owner@example.test', status: 'active' }) });
  const duplicate = createPlatformAdminRepository({ ...config, fetchImpl: async () => Response.json([{ email: 'owner@example.test', status: 'active' }, { email: 'owner@example.test', status: 'active' }]) });
  await assert.rejects(() => malformed.isPlatformAdmin('owner@example.test'), /unexpected result/);
  await assert.rejects(() => duplicate.isPlatformAdmin('owner@example.test'), /unexpected result/);
});

test('requires a valid Supabase origin and server-only key', () => {
  assert.throws(() => createPlatformAdminRepository({ supabaseUrl: 'http://localhost:54321', serviceRoleKey: 'key' }), /HTTPS project origin/);
  assert.throws(() => createPlatformAdminRepository({ ...config, serviceRoleKey: '' }), /service key is invalid/);
});

test('lists platform workspaces with metadata-only projections and active member counts', async () => {
  const requests = [];
  const repository = createPlatformAdminRepository({
    ...config,
    tenantId: 'tenant-a',
    fetchImpl: async (url, init) => {
      const parsed = new URL(url);
      requests.push({ url: parsed, init });
      if (parsed.pathname === '/rest/v1/agencies') return Response.json([
        { id: 'tenant-a', name: 'Alpha', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-03T00:00:00Z' },
        { id: 'tenant-b', name: 'Beta', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z' },
      ]);
      if (parsed.pathname === '/rest/v1/workspace_stores') return Response.json([
        { tenant_id: 'tenant-a', store_key: 'workspace', updated_at: '2026-11-03T00:00:00Z' },
        { tenant_id: 'tenant-a', store_key: 'settings', updated_at: '2026-11-04T00:00:00Z' },
        { tenant_id: 'tenant-b', store_key: 'workspace', updated_at: '2026-11-02T00:00:00Z' },
      ]);
      if (parsed.pathname === '/rest/v1/workspace_memberships') return Response.json([
        { tenant_id: 'tenant-a', status: 'active' },
        { tenant_id: 'tenant-a', status: 'active' },
        { tenant_id: 'tenant-a', status: 'suspended' },
        { tenant_id: 'tenant-b', status: 'active' },
      ]);
      throw new Error('Unexpected repository path: ' + parsed.pathname);
    },
  });
  const rows = await repository.listWorkspaces();
  assert.deepEqual(rows, [
    {
      id: 'tenant-a', name: 'Alpha', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-03T00:00:00Z',
      activeMembers: 2, stores: ['workspace', 'settings'], lastUpdatedAt: '2026-11-04T00:00:00Z', isCurrentTenant: true,
    },
    {
      id: 'tenant-b', name: 'Beta', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z',
      activeMembers: 1, stores: ['workspace'], lastUpdatedAt: '2026-11-02T00:00:00Z', isCurrentTenant: false,
    },
  ]);
  assert.equal(requests.length, 3);
  assert.equal(requests[1].url.searchParams.get('select'), 'tenant_id,store_key,updated_at');
  assert.equal(requests[1].url.searchParams.has('payload'), false);
  assert.equal(requests[0].init.headers.Authorization, 'Bearer server-only-test-key');
  assert.equal(requests[0].init.headers.Range, '0-499');
});

test('records workspace-list audit with a normalized actor and bounded count', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return new Response(null, { status: 201 });
    },
  });
  assert.equal(await repository.recordWorkspaceListAudit({ actorEmail: ' OWNER@EXAMPLE.TEST ', count: 3 }), true);
  assert.equal(captured.url.pathname, '/rest/v1/platform_admin_audit_events');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Prefer, 'return=minimal');
  assert.deepEqual(JSON.parse(captured.init.body), {
    actor_email: 'owner@example.test', action: 'list_workspaces', entity_type: 'Workspace',
    entity_id: 'platform', target_tenant_id: null, details: { count: 3 },
  });
});

test('rejects invalid workspace-list audit input before network access', async () => {
  let called = false;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async () => { called = true; return new Response(null, { status: 201 }); },
  });
  await assert.rejects(() => repository.recordWorkspaceListAudit({ actorEmail: 'invalid', count: 1 }), /actor email is invalid/);
  await assert.rejects(() => repository.recordWorkspaceListAudit({ actorEmail: 'owner@example.test', count: -1 }), /count is invalid/);
  assert.equal(called, false);
});


test('workspace listing accepts exactly 10,000 rows and rejects any additional row', async () => {
  const rows = Array.from({ length: 10_000 }, (_, index) => ({
    id: 'tenant-' + index, name: 'Workspace ' + index, created_at: '2026-11-01T00:00:00Z', updated_at: null,
  }));
  let offsetCalls = 0;
  const exact = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      if (new URL(url).pathname !== '/rest/v1/agencies') return Response.json([]);
      const start = Number(init.headers.Range.split('-')[0]);
      offsetCalls += 1;
      if (start >= 10_000) return Response.json([]);
      return Response.json(rows.slice(start, start + 500));
    },
  });
  assert.equal((await exact.listWorkspaces()).length, 10_000);
  assert.equal(offsetCalls, 21);

  const overflow = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      if (new URL(url).pathname !== '/rest/v1/agencies') return Response.json([]);
      const start = Number(init.headers.Range.split('-')[0]);
      if (start >= 10_000) return Response.json([{ id: 'overflow', name: 'Overflow' }]);
      return Response.json(rows.slice(start, start + 500));
    },
  });
  await assert.rejects(() => overflow.listWorkspaces(), /exceeded the supported row limit/);
});

test('reads workspace controls only after validating the target and returns Node-compatible defaults', async () => {
  const calls = [];
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      const parsed = new URL(url); calls.push({ url: parsed, init });
      if (parsed.pathname === '/rest/v1/agencies') return Response.json([{ id: '11111111-1111-4111-8111-111111111111' }]);
      if (parsed.pathname === '/rest/v1/platform_workspace_controls') return Response.json([]);
      throw new Error('Unexpected path');
    },
  });
  const controls = await repository.getWorkspaceControls('11111111-1111-4111-8111-111111111111');
  assert.deepEqual(controls, {
    tenant_id: '11111111-1111-4111-8111-111111111111',
    status: 'active', feature_overrides: {}, reason: null, suspended_at: null, suspended_by_email: null,
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.searchParams.get('id'), 'eq.11111111-1111-4111-8111-111111111111');
  assert.equal(calls[1].url.searchParams.get('tenant_id'), 'eq.11111111-1111-4111-8111-111111111111');
});

test('workspace controls return null for a missing workspace and reject invalid IDs before network access', async () => {
  let called = false;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json([]); },
  });
  assert.equal(await repository.getWorkspaceControls('11111111-1111-4111-8111-111111111111'), null);
  called = false;
  await assert.rejects(() => repository.getWorkspaceControls('../other'), /Invalid workspace ID/);
  assert.equal(called, false);
});

test('workspace controls audit records target tenant and normalized actor', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return new Response(null, { status: 201 }); },
  });
  assert.equal(await repository.recordWorkspaceControlsAudit({
    actorEmail: ' OWNER@EXAMPLE.TEST ', targetTenantId: '11111111-1111-4111-8111-111111111111',
  }), true);
  assert.equal(captured.url.pathname, '/rest/v1/platform_admin_audit_events');
  assert.deepEqual(JSON.parse(captured.init.body), {
    actor_email: 'owner@example.test', action: 'view_workspace_controls', entity_type: 'WorkspaceControls',
    entity_id: '11111111-1111-4111-8111-111111111111', target_tenant_id: '11111111-1111-4111-8111-111111111111', details: {},
  });
});

test('lists workspace audit events with a bounded limit after verifying the target workspace', async () => {
  let captured;
  const events = [{ id: 'event-1', action: 'view_workspace_controls' }];
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      const parsed = new URL(url);
      if (parsed.pathname === '/rest/v1/agencies') return Response.json([{ id: '11111111-1111-4111-8111-111111111111' }]);
      captured = { url: parsed, init };
      return Response.json(events);
    },
  });
  assert.deepEqual(await repository.listWorkspaceAudit('11111111-1111-4111-8111-111111111111', '900'), events);
  assert.equal(captured.url.searchParams.get('target_tenant_id'), 'eq.11111111-1111-4111-8111-111111111111');
  assert.equal(captured.url.searchParams.get('order'), 'created_at.desc');
  assert.equal(captured.url.searchParams.get('limit'), '500');
});

test('workspace audit returns null for missing tenant and rejects invalid tenant IDs', async () => {
  let called = false;
  const repository = createPlatformAdminRepository({ ...config, fetchImpl: async () => { called = true; return Response.json([]); } });
  assert.equal(await repository.listWorkspaceAudit('11111111-1111-4111-8111-111111111111'), null);
  called = false;
  await assert.rejects(() => repository.listWorkspaceAudit('not-a-uuid'), /Invalid workspace ID/);
  assert.equal(called, false);
});

test('workspace details return aggregate-only data and exclude expired credits', async () => {
  const requests = [];
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      const parsed = new URL(url); requests.push({ url: parsed, init });
      if (parsed.pathname === '/rest/v1/agencies') return Response.json([{ id: '11111111-1111-4111-8111-111111111111', name: 'Alpha', created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-02T00:00:00Z' }]);
      if (parsed.pathname === '/rest/v1/workspace_stores') return Response.json([
        { store_key: 'settings', payload: { billingPlanId: 'growth' }, updated_at: '2026-11-03T00:00:00Z' },
        { store_key: 'workspace', payload: { requirements: [{ status: 'Open' }, { status: 'Closed' }], candidates: [{ id: 'c1' }, { id: 'c2' }] }, updated_at: '2026-11-04T00:00:00Z' },
      ]);
      if (parsed.pathname === '/rest/v1/workspace_memberships') return Response.json([
        { role_key: 'owner', status: 'active' }, { role_key: 'recruiter', status: 'active' }, { role_key: 'viewer', status: 'suspended' },
      ]);
      if (parsed.pathname === '/rest/v1/ai_credit_ledger') return Response.json([
        { entry_type: 'grant', bucket: 'included', credits_delta: 100, month: '2026-11', created_at: '2026-11-01T00:00:00Z', expires_at: '2026-12-01T00:00:00Z' },
        { entry_type: 'usage', bucket: 'included', credits_delta: -20, month: '2026-11', created_at: '2026-11-02T00:00:00Z', expires_at: null },
        { entry_type: 'grant', bucket: 'purchased', credits_delta: 50, month: '2026-11', created_at: '2026-11-03T00:00:00Z', expires_at: '2026-11-10T00:00:00Z' },
      ]);
      throw new Error('Unexpected path');
    },
  });
  const details = await repository.getWorkspaceDetails('11111111-1111-4111-8111-111111111111', new Date('2026-11-15T00:00:00Z'));
  assert.equal(details.workspace.name, 'Alpha');
  assert.equal(details.plan.planId, 'growth');
  assert.equal(details.members.active, 2);
  assert.deepEqual(details.members.roleCounts, { owner: 1, recruiter: 1 });
  assert.equal(details.usage.activeJobs, 1);
  assert.equal(details.usage.candidates, 2);
  assert.equal(details.aiCredits.totalBalance, 80);
  assert.equal(details.aiCredits.buckets.included, 80);
  assert.equal(details.aiCredits.buckets.purchased, 0);
  assert.equal(details.aiCredits.usedThisMonth, 20);
  assert.equal(details.aiCredits.ledgerEntries, 3);
  assert.equal(requests.length, 4);
  assert.equal(requests[1].url.searchParams.get('tenant_id'), 'eq.11111111-1111-4111-8111-111111111111');
  assert.equal(requests[3].url.searchParams.get('limit'), '10000');
});

test('workspace details return null for missing workspace and audit view is tenant scoped', async () => {
  let audit;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      const parsed = new URL(url);
      if (parsed.pathname === '/rest/v1/agencies') return Response.json([]);
      if (parsed.pathname === '/rest/v1/platform_admin_audit_events') { audit = JSON.parse(init.body); return new Response(null, { status: 201 }); }
      throw new Error('Unexpected path');
    },
  });
  assert.equal(await repository.getWorkspaceDetails('11111111-1111-4111-8111-111111111111'), null);
  await repository.recordWorkspaceDetailsAudit({ actorEmail: ' OWNER@EXAMPLE.TEST ', targetTenantId: '11111111-1111-4111-8111-111111111111' });
  assert.equal(audit.action, 'view_workspace_details');
  assert.equal(audit.target_tenant_id, '11111111-1111-4111-8111-111111111111');
});


test('updates workspace controls through one owner-checked atomic RPC and verifies the audit result', async () => {
  const targetTenantId = '22222222-2222-4222-8222-222222222222';
  const auditEventId = '33333333-3333-4333-8333-333333333333';
  const controls = { tenant_id: targetTenantId, status: 'suspended', feature_overrides: { crm: false }, reason: 'policy review', updated_by_email: 'owner@example.test' };
  let captured;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ controls, auditEventId });
    },
  });
  const result = await repository.updateWorkspaceControls({
    targetTenantId, actorEmail: ' OWNER@EXAMPLE.TEST ', status: 'suspended',
    featureOverrides: { crm: false }, reason: 'policy review',
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_platform_admin_update_workspace_controls');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_actor_email: 'owner@example.test',
    p_target_tenant_id: targetTenantId,
    p_status: 'suspended',
    p_feature_overrides: { crm: false },
    p_reason: 'policy review',
  });
  assert.equal(captured.init.headers.Authorization, 'Bearer server-only-test-key');
  assert.deepEqual(result, { controls, auditEventId });
});

test('invalid workspace feature overrides and missing reasons do not call the database', async () => {
  let called = false;
  const repository = createPlatformAdminRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({}); },
  });
  const common = { targetTenantId: '22222222-2222-4222-8222-222222222222', actorEmail: 'owner@example.test' };
  await assert.rejects(repository.updateWorkspaceControls({
    ...common, featureOverrides: { unknownFeature: true }, reason: 'policy review',
  }), TypeError);
  await assert.rejects(repository.updateWorkspaceControls({
    ...common, status: 'suspended',
  }), TypeError);
  assert.equal(called, false);
});
