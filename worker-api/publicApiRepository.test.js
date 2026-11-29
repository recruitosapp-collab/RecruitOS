import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicApiRepository } from './publicApiRepository.js';

test('public API repository calls only fixed Supabase RPC names with server-only credentials', async () => {
  const calls = [];
  const repository = createPublicApiRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'synthetic-service-role-secret',
    fetchImpl: async (url, init) => {
      calls.push({ url: new URL(url), init });
      return Response.json({ tenant_id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', key_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', scopes: ['requirements:read'] });
    },
  });
  const result = await repository.authenticateCredential({
    keyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    secretHash: 'a'.repeat(64),
    credentialType: 'api_key',
    environment: 'production',
  });
  assert.equal(result.key_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(calls[0].url.pathname, '/rest/v1/rpc/recruitos_authenticate_public_api_credential');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer synthetic-service-role-secret');
  assert.equal(calls[0].init.headers.apikey, 'synthetic-service-role-secret');
  assert.equal(calls[0].init.body.includes('synthetic-service-role-secret'), false);
});

test('repository verifies owner membership through one fixed service-role RPC', async () => {
  const calls = [];
  const api = createPublicApiRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'synthetic-service-role-secret',
    fetchImpl: async (url, init) => { calls.push({ url: new URL(url), body: JSON.parse(init.body) }); return Response.json(true); },
  });
  const verified = await api.assertIntegrationOwner({
    tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    actorId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  });
  assert.equal(verified, true);
  assert.equal(calls[0].url.pathname, '/rest/v1/rpc/recruitos_verify_integration_owner');
  assert.deepEqual(calls[0].body, {
    p_tenant_id: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    p_actor_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  });
});

test('public API repository rejects malformed origins and missing service keys', () => {
  assert.throws(() => createPublicApiRepository({ supabaseUrl: 'http://recruitos.test', serviceRoleKey: 'x' }));
  assert.throws(() => createPublicApiRepository({ supabaseUrl: 'https://recruitos.test', serviceRoleKey: '' }));
});

test('repository errors expose only HTTP status, not Supabase response bodies', async () => {
  const repository = createPublicApiRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'secret',
    fetchImpl: async () => new Response('sensitive database error body', { status: 500 }),
  });
  await assert.rejects(
    repository.listApiKeys({ tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218', actorId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }),
    (error) => error.message.includes('HTTP 500') && !error.message.includes('sensitive'),
  );
});


test('webhook subscription creation and dispatcher claims pass an explicit environment to Supabase', async () => {
  const calls = [];
  const api = createPublicApiRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'synthetic-service-role-secret',
    fetchImpl: async (url, init) => { calls.push({ url: new URL(url), body: JSON.parse(init.body) }); return Response.json({ ok: true }); },
  });
  await api.createWebhookSubscription({ tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218', actorId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', subscriptionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', environment: 'preview', name: 'Preview', endpointUrl: 'https://hooks.example.com', eventTypes: ['test.ping'], secretCiphertext: 'ciphertext', secretIv: '123456789012', secretFingerprint: 'a'.repeat(64), secretKeyVersion: 1 });
  await api.claimDueWebhookDeliveries(20, 'preview');
  assert.equal(calls[0].body.p_environment, 'preview');
  assert.equal(calls[1].body.p_environment, 'preview');
  assert.equal(calls[1].url.pathname, '/rest/v1/rpc/recruitos_claim_due_webhook_deliveries');
});
