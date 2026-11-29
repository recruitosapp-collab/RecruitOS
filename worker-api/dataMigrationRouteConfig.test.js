import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const COMMON = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
function enabled(flag, extra = {}) { return { ...COMMON, [flag]: 'true', ...extra }; }
const validKey = (byte) => btoa(String.fromCharCode(...new Uint8Array(32).fill(byte)));
const DATA_MIGRATION_KEYS = {
  RECRUITOS_DOCUMENT_ENCRYPTION_KEY: validKey(1),
  RECRUITOS_BACKUP_SIGNING_KEY: validKey(2),
};

test('Data Migration route is centrally reserved and disabled by default', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: COMMON,
  });
  assert.equal(config.group, 'data-migration');
  assert.equal(config.enabled, false);
  assert.equal(config.ready, false);
});

test('Data Migration route exposes only the owner-handler path and method contract', () => {
  const env = enabled('RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', DATA_MIGRATION_KEYS);
  const jobId = '00000000-0000-4000-8000-000000000001';
  for (const [pathname, method, expected] of [
    ['/api/integrations/data-migration/jobs', 'GET', true],
    ['/api/integrations/data-migration/jobs', 'POST', true],
    ['/api/integrations/data-migration/jobs/' + jobId, 'GET', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/events', 'GET', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/errors', 'GET', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/download', 'GET', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/chunks', 'POST', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/preview', 'POST', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/commit', 'POST', true],
    ['/api/integrations/data-migration/jobs/' + jobId + '/cancel', 'POST', true],
    ['/api/integrations/data-migration/jobs', 'DELETE', false],
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method, env });
    assert.equal(config.group, 'data-migration', pathname);
    assert.equal(config.ready, true, pathname);
    assert.equal(config.pathSupported, true, pathname);
    assert.equal(config.methodAllowed, expected, pathname + ' ' + method);
  }
});

test('Data Migration rejects malformed and encoded job paths before upstream fallback', () => {
  const env = enabled('RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', DATA_MIGRATION_KEYS);
  for (const pathname of [
    '/api/integrations/data-migration/jobs/not-a-uuid',
    '/api/integrations/data-migration/jobs/00000000-0000-4000-8000-000000000001%2fdownload',
    '/api/integrations/data-migration/jobs/00000000-0000-4000-8000-000000000001/unknown',
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'GET', env });
    assert.equal(config.group, 'data-migration', pathname);
    assert.equal(config.pathSupported, false, pathname);
    assert.equal(config.methodAllowed, false, pathname);
  }
});

test('Data Migration fails closed when encryption or archive-signing keys are missing', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED'),
  });
  assert.equal(config.ready, false);
  assert.ok(config.missingBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
  assert.ok(config.missingBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));
});

test('Data Migration rejects invalid, noncanonical and reused cryptographic keys', () => {
  const invalid = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'not-a-key',
      RECRUITOS_BACKUP_SIGNING_KEY: 'also-not-a-key',
    }),
  });
  assert.equal(invalid.ready, false);
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));

  const reused = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: validKey(3),
      RECRUITOS_BACKUP_SIGNING_KEY: validKey(3),
    }),
  });
  assert.equal(reused.ready, false);
  assert.ok(reused.invalidBindings.includes('DATA_MIGRATION_KEYS_MUST_BE_DISTINCT'));
});

test('Preview Data Migration requires separate valid encryption and signing keys', () => {
  const preview = {
    RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: validKey(4),
    RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY: validKey(5),
  };
  const ready = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: preview,
    isPreview: true,
  });
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.missingBindings, []);
  assert.deepEqual(ready.invalidBindings, []);

  const missing = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: { ...preview, RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY: undefined },
    isPreview: true,
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY'));
});


test('Data Migration is matched before the broader Public API integrations family', () => {
  const migration = resolveEnabledRouteConfig({
    pathname: '/api/integrations/data-migration/jobs',
    method: 'GET',
    env: COMMON,
  });
  assert.equal(migration.group, 'data-migration');
  assert.equal(migration.enabled, false);
  assert.equal(migration.ready, false);

  const publicApi = resolveEnabledRouteConfig({
    pathname: '/api/integrations/api-keys',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED'),
  });
  assert.equal(publicApi.group, 'public-api');
  assert.equal(publicApi.methodAllowed, true);
  assert.equal(publicApi.ready, true);
});
