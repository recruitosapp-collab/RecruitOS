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
