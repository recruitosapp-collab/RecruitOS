import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const COMMON = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};

function enabled(flag, extra = {}) {
  return { ...COMMON, [flag]: 'true', ...extra };
}

const validKey = (byte) => btoa(String.fromCharCode(...new Uint8Array(32).fill(byte)));
const DATA_MIGRATION_KEYS = {
  RECRUITOS_DOCUMENT_ENCRYPTION_KEY: validKey(1),
  RECRUITOS_BACKUP_SIGNING_KEY: validKey(2),
};

test('all current main route families are disabled by default', () => {
  for (const pathname of [
    '/api/auth/login',
    '/api/documents',
    '/api/workspace',
    '/api/roles',
    '/api/users/123',
    '/api/audit',
    '/api/settings',
    '/api/integrations/data-migration/jobs',
  ]) {
    assert.equal(resolveEnabledRouteConfig({ pathname, method: 'GET', env: COMMON }), null, pathname);
  }
});

test('auth routes resolve one family and enforce exact methods', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/auth/login',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED'),
  });
  assert.equal(config.group, 'auth-session');
  assert.equal(config.ready, true);
  assert.equal(config.pathSupported, true);
  assert.equal(config.methodAllowed, true);

  const unsupported = resolveEnabledRouteConfig({
    pathname: '/api/auth/login',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED'),
  });
  assert.equal(unsupported.methodAllowed, false);
  assert.deepEqual(unsupported.allowedMethods, ['POST']);
});

test('documents expose only Node-compatible methods for each path shape', () => {
  const env = enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', {
    RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'test-document-key',
  });
  for (const [pathname, method, expected] of [
    ['/api/documents', 'GET', true],
    ['/api/documents', 'PUT', true],
    ['/api/documents', 'POST', true],
    ['/api/documents/abc/retention', 'PATCH', true],
    ['/api/documents/abc', 'DELETE', true],
    ['/api/documents/abc', 'GET', false],
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method, env });
    assert.equal(config.group, 'documents');
    assert.equal(config.methodAllowed, expected, pathname + ' ' + method);
  }
});

test('documents fail closed when the encryption binding is absent', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED'),
  });
  assert.equal(config.ready, false);
  assert.deepEqual(config.missingBindings, ['RECRUITOS_DOCUMENT_ENCRYPTION_KEY']);
});

test('workspace and settings expose only GET and PUT', () => {
  for (const [pathname, flag, group] of [
    ['/api/workspace', 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', 'workspace'],
    ['/api/settings', 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', 'settings'],
  ]) {
    const get = resolveEnabledRouteConfig({ pathname, method: 'GET', env: enabled(flag) });
    const put = resolveEnabledRouteConfig({ pathname, method: 'PUT', env: enabled(flag) });
    const post = resolveEnabledRouteConfig({ pathname, method: 'POST', env: enabled(flag) });
    assert.equal(get.group, group);
    assert.equal(get.methodAllowed, true);
    assert.equal(put.methodAllowed, true);
    assert.equal(post.methodAllowed, false);
    assert.deepEqual(post.allowedMethods, ['GET', 'PUT']);
  }
});

test('team route methods distinguish collection, item and audit endpoints', () => {
  const env = enabled('RECRUITOS_WORKER_TEAM_ROUTES_ENABLED');
  for (const [pathname, method, expected] of [
    ['/api/roles', 'GET', true],
    ['/api/roles', 'POST', true],
    ['/api/roles/role-1', 'PATCH', true],
    ['/api/roles/role-1', 'DELETE', true],
    ['/api/users', 'GET', true],
    ['/api/users/user-1', 'PATCH', true],
    ['/api/audit', 'GET', true],
    ['/api/audit', 'POST', false],
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method, env });
    assert.equal(config.group, 'team');
    assert.equal(config.methodAllowed, expected, pathname + ' ' + method);
  }
});

test('unknown nested paths in an enabled family are captured as unsupported', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/documents/abc/unknown/extra',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'test-document-key',
    }),
  });
  assert.equal(config.group, 'documents');
  assert.equal(config.pathSupported, false);
  assert.equal(config.methodAllowed, false);
});

test('encoded, case-variant and repeated-separator paths are recognized but noncanonical', () => {
  const env = enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED');
  for (const pathname of ['/API/AUTH/LOGIN', '/api/%61uth/login', '/api//auth/login', '/api\\auth\\login']) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'POST', env });
    assert.equal(config.group, 'auth-session', pathname);
    assert.equal(config.pathSupported, false, pathname);
  }
});

test('rejects single- and multi-encoded path separators inside native resource IDs', () => {
  const documentEnv = enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', {
    RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'test-document-key',
  });
  for (const pathname of [
    '/api/documents/a%2fb',
    '/api/documents/a%252fb',
    '/api/documents/a%5cb',
    '/api/documents/a%255cb',
    '/api/documents/a%25252fb',
    '/api/documents/a%2525252fb',
    '/api/documents/a%252525252fb',
    '/api/documents/a%2525255cb',
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'DELETE', env: documentEnv });
    assert.equal(config.group, 'documents', pathname);
    assert.equal(config.pathSupported, false, pathname);
    assert.equal(config.methodAllowed, false, pathname);
  }

  const teamEnv = enabled('RECRUITOS_WORKER_TEAM_ROUTES_ENABLED');
  for (const pathname of ['/api/users/a%2fb', '/api/roles/a%252fb', '/api/users/a%2525252fb']) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'DELETE', env: teamEnv });
    assert.equal(config.group, 'team', pathname);
    assert.equal(config.pathSupported, false, pathname);
    assert.equal(config.methodAllowed, false, pathname);
  }
});

test('path-family matching does not capture similarly named routes', () => {
  const env = enabled('RECRUITOS_WORKER_TEAM_ROUTES_ENABLED');
  for (const pathname of ['/api/roles-extra', '/api/usersx', '/api/audit-log']) {
    assert.equal(resolveEnabledRouteConfig({ pathname, method: 'GET', env }), null, pathname);
  }
});

test('feature flags must be the exact string true', () => {
  for (const value of [true, 1, 'TRUE', '1', 'false', undefined]) {
    const config = resolveEnabledRouteConfig({
      pathname: '/api/workspace',
      method: 'GET',
      env: { ...COMMON, RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: value },
    });
    assert.equal(config, null);
  }
});

test('every route family has a single unambiguous dispatch group', () => {
  const cases = [
    ['/api/auth/session', 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', 'auth-session'],
    ['/api/documents', 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', 'documents'],
    ['/api/workspace', 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', 'workspace'],
    ['/api/users', 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED', 'team'],
    ['/api/settings', 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', 'settings'],
  ];
  for (const [pathname, flag, expectedGroup] of cases) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'GET', env: enabled(flag, {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'test-document-key',
    }) });
    assert.equal(config.group, expectedGroup);
  }
});
test('team item IDs preserve Node-compatible case and reject non-Node identifier shapes', () => {
  const env = enabled('RECRUITOS_WORKER_TEAM_ROUTES_ENABLED');
  for (const [pathname, method, expected] of [
    ['/api/users/USER_ABC-123', 'PATCH', true],
    ['/api/roles/ROLE_ABC-123', 'DELETE', true],
    ['/api/users/user.1', 'PATCH', false],
    ['/api/roles/role.1', 'DELETE', false],
    ['/api/users/user%2D1', 'PATCH', false],
    ['/api/roles/role%2D1', 'DELETE', false],
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method, env });
    assert.equal(config.group, 'team', pathname);
    assert.equal(config.pathSupported, expected, pathname);
    assert.equal(config.methodAllowed, expected, pathname);
  }
});


test('Preview routes require dedicated Supabase and tenant bindings, not production bindings', () => {
  const previewEnv = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  };
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/auth/setup-status',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', COMMON),
    isPreview: true,
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_SUPABASE_URL'));
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY'));
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_TENANT_ID'));

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/auth/setup-status',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', previewEnv),
    isPreview: true,
  });
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.missingBindings, []);
});

test('Preview documents require a separate document encryption key', () => {
  const env = {
    ...COMMON,
    RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  };
  const missing = resolveEnabledRouteConfig({ pathname: '/api/documents', method: 'GET', env, isPreview: true });
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY'));
  const ready = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'GET',
    env: { ...env, RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: 'preview-document-key' },
    isPreview: true,
  });
  assert.equal(ready.ready, true);
});

test('owner setup requires an environment-specific setup token', () => {
  const productionMissing = resolveEnabledRouteConfig({
    pathname: '/api/auth/setup',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED'),
  });
  assert.ok(productionMissing.missingBindings.includes('RECRUITOS_SETUP_TOKEN'));
  const previewMissing = resolveEnabledRouteConfig({
    pathname: '/api/auth/setup',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    }),
    isPreview: true,
  });
  assert.ok(previewMissing.missingBindings.includes('RECRUITOS_PREVIEW_SETUP_TOKEN'));
});

test('production tenant selector rollout requires the Preview tenant exclusion binding', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'GET',
    env: {
      ...COMMON,
      RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
    },
  });
  assert.ok(config.missingBindings.includes('RECRUITOS_PREVIEW_TENANT_ID'));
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
