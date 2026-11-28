import test from 'node:test';
import assert from 'node:assert/strict';
import { createDataMigrationRepository } from './dataMigrationRepository.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

test('repository requires a valid tenant and server credential', () => {
  assert.throws(() => createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: '', tenantId }), /service key/);
  assert.throws(() => createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server', tenantId: 'other' }), /tenant ID/);
  assert.throws(() => createDataMigrationRepository({ supabaseUrl: 'http://example.supabase.co', serviceRoleKey: 'server', tenantId }), /HTTPS/);
});

test('job creation and chunk persistence use tenant-scoped RPC arguments', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return Response.json({ id: '00000000-0000-4000-8000-000000000001', tenant_id: tenantId, status: 'created' });
  };
  const repository = createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server-only', tenantId, fetchImpl });
  await repository.createJob({
    actorUserId: 'owner-1', operation: 'import', format: 'csv', entityType: 'candidates',
    sourceSystem: 'generic', idempotencyKey: 'migration-12345678', requestHash: 'a'.repeat(64), mapping: {}, options: {},
  });
  await repository.appendChunk('00000000-0000-4000-8000-000000000001', 'source', 0, 'b'.repeat(64), { base64: 'YWJj' });
  assert.equal(calls[0].url.pathname, '/rest/v1/rpc/recruitos_create_data_migration_job');
  assert.equal(JSON.parse(calls[0].init.body).p_tenant_id, tenantId);
  assert.equal(calls[1].url.pathname, '/rest/v1/rpc/recruitos_append_data_migration_chunk');
  assert.equal(JSON.parse(calls[1].init.body).p_tenant_id, tenantId);
  assert.equal(calls[1].init.headers.Authorization, 'Bearer server-only');
});

test('job event reads are tenant-scoped RPC calls', async () => {
  let call;
  const fetchImpl = async (url, init) => {
    call = { url: new URL(url), body: JSON.parse(init.body) };
    return Response.json([]);
  };
  const repository = createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server', tenantId, fetchImpl });
  const events = await repository.listEvents('00000000-0000-4000-8000-000000000001', 50);
  assert.deepEqual(events, []);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_read_data_migration_job_events');
  assert.equal(call.body.p_tenant_id, tenantId);
});

test('store snapshot query is constrained by tenant and approved store key', async () => {
  let requested;
  const fetchImpl = async (url) => {
    requested = new URL(url);
    return Response.json([{ tenant_id: tenantId, store_key: 'workspace', payload: { candidates: [] }, updated_at: '2026-11-28T00:00:00Z' }]);
  };
  const repository = createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server', tenantId, fetchImpl });
  const snapshot = await repository.readStoreSnapshot('workspace');
  assert.equal(requested.searchParams.get('tenant_id'), 'eq.' + tenantId);
  assert.equal(requested.searchParams.get('store_key'), 'eq.workspace');
  assert.deepEqual(snapshot.payload, { candidates: [] });
  await assert.rejects(() => repository.readStoreSnapshot('users'), /Unsupported/);
});

test('repository rejects a response that escapes the requested tenant', async () => {
  const fetchImpl = async () => Response.json([{ tenant_id: '00000000-0000-4000-8000-000000000099', store_key: 'workspace', payload: {} }]);
  const repository = createDataMigrationRepository({ supabaseUrl: 'https://example.supabase.co', serviceRoleKey: 'server', tenantId, fetchImpl });
  await assert.rejects(() => repository.readStoreSnapshot('workspace'), /tenant scope/);
});
