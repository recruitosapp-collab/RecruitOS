import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlatformAdminRepository } from './platformAdminStore.js';

const tenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const agency = { id: tenant, name: 'RecruitOS Demo', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-11-01T00:00:00.000Z' };

function response(data) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('platform admin lookup normalizes email and requires active status', async () => {
  const seen = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server-secret',
    fetchImpl: async (url) => { seen.push(String(url)); return response([{ email: 'admin@example.com', status: 'active' }]); },
  });
  assert.equal(await repository.isActiveAdmin(' Admin@Example.com '), true);
  assert.match(seen[0], /email=eq\.admin%40example\.com/);
});

test('workspace directory combines tenant stores and active membership counts', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server-secret',
    fetchImpl: async (url) => {
      const path = new URL(url).pathname;
      if (path.endsWith('/agencies')) return response([agency]);
      if (path.endsWith('/workspace_stores')) return response([{ tenant_id: tenant, store_key: 'workspace', updated_at: '2026-11-02T00:00:00.000Z' }]);
      if (path.endsWith('/workspace_memberships')) return response([{ tenant_id: tenant, status: 'active' }, { tenant_id: tenant, status: 'suspended' }]);
      return response([]);
    },
  });
  const result = await repository.listWorkspaces(tenant);
  assert.equal(result[0].activeMembers, 1);
  assert.deepEqual(result[0].stores, ['workspace']);
  assert.equal(result[0].isCurrentTenant, true);
});

test('negative platform credit adjustments cannot exceed the granted admin balance', async () => {
  const calls = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server-secret',
    fetchImpl: async (url, init = {}) => {
      const parsed = new URL(url);
      calls.push({ url: String(url), method: init.method || 'GET', body: init.body });
      if (parsed.pathname.endsWith('/agencies')) return response([agency]);
      if (parsed.pathname.endsWith('/ai_credit_ledger')) return response([{ bucket: 'admin', credits_delta: 5, expires_at: null }]);
      if (parsed.pathname.endsWith('/rpc/recruitos_ai_credit_adjust')) return response({ ok: true });
      return response([]);
    },
  });
  await assert.rejects(repository.adjustCredits({ targetTenantId: tenant, creditsDelta: -6, reason: 'Remove unused credits', actorEmail: 'admin@example.com' }), /existing platform-admin granted credit balance/);
  assert.equal(calls.some((call) => call.url.includes('/rpc/recruitos_ai_credit_adjust')), false);
  assert.ok(calls.some((call) => call.url.includes('tenant_id=eq.' + tenant)));
});

test('rejects invalid Supabase origins and malformed tenant identifiers', async () => {
  assert.throws(() => createPlatformAdminRepository({ supabaseUrl: 'http://example.supabase.co', serviceRoleKey: 'secret' }), /HTTPS/);
  const repository = createPlatformAdminRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'secret', fetchImpl: async () => response([]) });
  await assert.rejects(repository.getControls('not-a-uuid'), /Invalid workspace ID/);
});

test('platform admin audit writes accept an empty successful PostgREST response', async () => {
  let captured;
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server-secret',
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init };
      return new Response(null, { status: 201 });
    },
  });
  await repository.writeAudit({ actorEmail: 'Admin@Example.com', action: 'list_workspaces', entityType: 'Workspace', details: { count: 1 } });
  assert.match(captured.url, /platform_admin_audit_events/);
  assert.equal(JSON.parse(captured.init.body)[0].actor_email, 'admin@example.com');
});

test('maps platform-admin credit RPC rows to the legacy camel-case response contract', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server-secret',
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith('/agencies')) return response([agency]);
      if (parsed.pathname.endsWith('/ai_credit_ledger')) return response([]);
      if (parsed.pathname.endsWith('/rpc/recruitos_ai_credit_adjust')) return response({
        duplicate: false,
        entry: { id: 'entry-1', entry_type: 'admin_adjustment', bucket: 'admin', credits_delta: 25, month: '2026-11', idempotency_key: 'admin:entry', created_at: '2026-11-25T00:00:00.000Z' },
      });
      return response([]);
    },
  });
  const result = await repository.adjustCredits({ targetTenantId: tenant, creditsDelta: 25, reason: 'Support credit grant', actorEmail: 'admin@example.com' });
  assert.equal(result.entry.type, 'admin_adjustment');
  assert.equal(result.entry.creditsDelta, 25);
  assert.equal(result.entry.idempotencyKey, 'admin:entry');
});
