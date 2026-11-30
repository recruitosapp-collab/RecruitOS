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

test('all current main route families are disabled by default', () => {
  for (const pathname of [
    '/api/auth/login',
    '/api/health',
    '/api/documents',
    '/api/workspace',
    '/api/roles',
    '/api/users/123',
    '/api/audit',
    '/api/settings',
    '/api/platform-admin/workspaces',
  ]) {
    assert.equal(resolveEnabledRouteConfig({ pathname, method: 'GET', env: COMMON }), null, pathname);
  }
});

test('disabled Public API paths remain reserved and fail closed', () => {
  for (const pathname of ['/api/v1', '/api/integrations/api-keys']) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'GET', env: COMMON });
    assert.equal(config.group, 'public-api', pathname);
    assert.equal(config.enabled, false, pathname);
    assert.equal(config.methodAllowed, true, pathname);
    assert.equal(config.ready, false, pathname);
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
    env: { ...env, RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') },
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


test('health is opt-in and requires only explicit allowed origins, not tenant or database bindings', () => {
  const production = resolveEnabledRouteConfig({
    pathname: '/api/health',
    method: 'GET',
    env: {
      RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
      RECRUITOS_TENANT_ID: COMMON.RECRUITOS_TENANT_ID,
      RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
    },
  });
  assert.equal(production.group, 'health');
  assert.equal(production.pathSupported, true);
  assert.equal(production.methodAllowed, true);
  assert.equal(production.ready, true);
  assert.deepEqual(production.missingBindings, []);

  const preview = resolveEnabledRouteConfig({
    pathname: '/api/health',
    method: 'GET',
    env: {
      RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
      RECRUITOS_PREVIEW_ALLOWED_ORIGINS: 'https://preview.example.test',
    },
    isPreview: true,
  });
  assert.equal(preview.ready, true);
  assert.deepEqual(preview.missingBindings, []);

  const missingOrigins = resolveEnabledRouteConfig({
    pathname: '/api/health',
    method: 'GET',
    env: {
      RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
      RECRUITOS_TENANT_ID: COMMON.RECRUITOS_TENANT_ID,
    },
  });
  assert.equal(missingOrigins.ready, false);
  assert.deepEqual(missingOrigins.missingBindings, ['RECRUITOS_ALLOWED_ORIGINS']);

  const unsupported = resolveEnabledRouteConfig({
    pathname: '/api/health',
    method: 'POST',
    env: {
      RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
      RECRUITOS_TENANT_ID: COMMON.RECRUITOS_TENANT_ID,
      RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
    },
  });
  assert.equal(unsupported.pathSupported, true);
  assert.equal(unsupported.methodAllowed, false);
  assert.deepEqual(unsupported.allowedMethods, ['GET']);
});


test('Public API v1 and owner integration routes resolve through the canonical registry', () => {
  const env = enabled('RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED');
  for (const pathname of ['/api/v1', '/api/v1/requirements', '/api/v1/requirements/req-1']) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'GET', env });
    assert.equal(config.group, 'public-api', pathname);
    assert.equal(config.pathSupported, true, pathname);
    assert.equal(config.methodAllowed, true, pathname);
    assert.equal(config.ready, true, pathname);
  }

  const readOnly = resolveEnabledRouteConfig({
    pathname: '/api/v1/requirements',
    method: 'POST',
    env,
  });
  assert.equal(readOnly.pathSupported, true);
  assert.equal(readOnly.methodAllowed, false);
  assert.deepEqual(readOnly.allowedMethods, ['GET']);

  for (const [pathname, method, allowed] of [
    ['/api/integrations/roles', 'GET', ['GET']],
    ['/api/integrations/api-keys', 'POST', ['GET', 'POST']],
    ['/api/integrations/api-keys/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/rotate', 'POST', ['POST']],
    ['/api/integrations/api-keys/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'DELETE', ['DELETE']],
    ['/api/integrations/webhooks/events', 'GET', ['GET']],
    ['/api/integrations/webhooks', 'GET', ['GET', 'POST']],
    ['/api/integrations/webhooks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/test', 'POST', ['POST']],
    ['/api/integrations/webhooks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/deliveries', 'GET', ['GET']],
    ['/api/integrations/webhooks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'DELETE', ['DELETE']],
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method, env });
    assert.equal(config.group, 'public-api', pathname);
    assert.equal(config.pathSupported, true, pathname);
    assert.equal(config.methodAllowed, true, pathname);
    assert.deepEqual(config.allowedMethods, allowed, pathname);
  }
});

test('Public API webhook creation and rotation require environment-specific encryption and egress bindings', () => {
  const createMissing = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED'),
  });
  assert.ok(createMissing.missingBindings.includes('RECRUITOS_WEBHOOK_ENCRYPTION_KEY'));
  assert.ok(createMissing.missingBindings.includes('RECRUITOS_WEBHOOK_ALLOWED_HOSTS'));
  assert.equal(createMissing.ready, false);

  const invalidKey = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED', {
      RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'not-a-key',
      RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'hooks.acmeintegration.com',
    }),
  });
  assert.ok(invalidKey.invalidBindings.includes('RECRUITOS_WEBHOOK_ENCRYPTION_KEY'));
  assert.equal(invalidKey.ready, false);

  const validKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
  const createReady = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED', {
      RECRUITOS_WEBHOOK_ENCRYPTION_KEY: validKey,
      RECRUITOS_WEBHOOK_ALLOWED_HOSTS: 'hooks.acmeintegration.com',
    }),
  });
  assert.equal(createReady.ready, true);

  const rotateReady = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/rotate-secret',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED', {
      RECRUITOS_WEBHOOK_ENCRYPTION_KEY: validKey,
    }),
  });
  assert.equal(rotateReady.ready, true);

  const previewMissing = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks',
    method: 'POST',
    isPreview: true,
    env: {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
    },
  });
  assert.ok(previewMissing.missingBindings.includes('RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY'));
  assert.ok(previewMissing.missingBindings.includes('RECRUITOS_PREVIEW_WEBHOOK_ALLOWED_HOSTS'));
});

test('AI generation is reserved when disabled and exposes only POST', () => {
  const disabled = resolveEnabledRouteConfig({ pathname: '/api/ai/gemini/generate', method: 'POST', env: COMMON });
  assert.equal(disabled.group, 'ai-generation');
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.pathSupported, true);
  assert.equal(disabled.methodAllowed, true);

  const unsupported = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/generate',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED', { GEMINI_API_KEY: 'test-gemini-key' }),
  });
  assert.equal(unsupported.group, 'ai-generation');
  assert.equal(unsupported.pathSupported, true);
  assert.equal(unsupported.methodAllowed, false);
  assert.deepEqual(unsupported.allowedMethods, ['POST']);
});

test('Gemini consent routes do not require a Gemini provider secret and local Ollama remains separately reserved', () => {
  const consent = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/consent',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED'),
  });
  assert.equal(consent.group, 'ai-generation');
  assert.equal(consent.ready, true);
  assert.deepEqual(consent.missingBindings, []);
  const consentWrite = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/consent',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED'),
  });
  assert.equal(consentWrite.ready, true);
  assert.deepEqual(consentWrite.allowedMethods, ['GET', 'POST']);

  const local = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED', { GEMINI_API_KEY: 'test-gemini-key' }),
  });
  assert.equal(local.group, 'local-ai-compat');
  assert.equal(local.enabled, false);
  assert.equal(local.pathSupported, true);
  assert.equal(local.methodAllowed, true);
  assert.equal(local.ready, false);
});

test('production AI generation requires a Gemini secret and tenant-bound Supabase configuration', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/generate',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED'),
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('GEMINI_API_KEY'));

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/generate',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED', { GEMINI_API_KEY: 'test-gemini-key' }),
  });
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.missingBindings, []);
});

test('Preview AI generation requires a dedicated Preview Gemini secret', () => {
  const preview = {
    RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  };
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/generate', method: 'POST', env: { ...preview, GEMINI_API_KEY: 'production-key' }, isPreview: true,
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_GEMINI_API_KEY'));

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/ai/gemini/generate', method: 'POST',
    env: { ...preview, RECRUITOS_PREVIEW_GEMINI_API_KEY: 'preview-gemini-key' }, isPreview: true,
  });
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.missingBindings, []);
});

test('local Ollama compatibility routes are reserved when disabled and use exact methods when enabled', () => {
  const cases = [
    ['/api/ai/models', 'GET', 'POST'],
    ['/api/ai/generate', 'POST', 'GET'],
  ];
  for (const [pathname, method, unsupportedMethod] of cases) {
    const disabled = resolveEnabledRouteConfig({ pathname, method, env: COMMON });
    assert.equal(disabled.group, 'local-ai-compat');
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.pathSupported, true);
    assert.equal(disabled.methodAllowed, true);

    const enabledConfig = resolveEnabledRouteConfig({
      pathname,
      method,
      env: enabled('RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED'),
    });
    assert.equal(enabledConfig.group, 'local-ai-compat');
    assert.equal(enabledConfig.ready, true);

    const unsupported = resolveEnabledRouteConfig({
      pathname,
      method: unsupportedMethod,
      env: enabled('RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED'),
    });
    assert.equal(unsupported.group, 'local-ai-compat');
    assert.equal(unsupported.pathSupported, true);
    assert.equal(unsupported.methodAllowed, false);
  }
});

test('platform-admin read routes are opt-in and unported paths are reserved', () => {
  const disabled = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/status',
    method: 'GET',
    env: COMMON,
  });
  assert.equal(disabled, null);

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/status',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(ready.group, 'platform-admin');
  assert.equal(ready.pathSupported, true);
  assert.equal(ready.methodAllowed, true);
  assert.equal(ready.ready, true);

  const unsupported = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/status',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(unsupported.group, 'platform-admin');
  assert.equal(unsupported.pathSupported, true);
  assert.equal(unsupported.methodAllowed, false);
  const workspaces = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(workspaces.group, 'platform-admin');
  assert.equal(workspaces.pathSupported, true);
  assert.equal(workspaces.methodAllowed, true);

  const unsupportedMethod = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(unsupportedMethod.group, 'platform-admin');
  assert.equal(unsupportedMethod.pathSupported, true);
  assert.equal(unsupportedMethod.methodAllowed, false);

  const controls = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/controls',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(controls.group, 'platform-admin');
  assert.equal(controls.pathSupported, true);
  assert.equal(controls.methodAllowed, true);

  const audit = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/audit',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(audit.group, 'platform-admin');
  assert.equal(audit.pathSupported, true);
  assert.equal(audit.methodAllowed, true);

  const controlsWrite = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/controls',
    method: 'PATCH',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(controlsWrite.group, 'platform-admin');
  assert.equal(controlsWrite.pathSupported, true);
  assert.equal(controlsWrite.methodAllowed, true);

  const details = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/details',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(details.group, 'platform-admin');
  assert.equal(details.pathSupported, true);
  assert.equal(details.methodAllowed, true);

  const planMutation = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/plan',
    method: 'PATCH',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(planMutation.group, 'platform-admin');
  assert.equal(planMutation.pathSupported, true);
  assert.equal(planMutation.methodAllowed, true);

  const notYetPorted = resolveEnabledRouteConfig({
    pathname: '/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/secrets',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED'),
  });
  assert.equal(notYetPorted.group, 'platform-admin');
  assert.equal(notYetPorted.pathSupported, false);
  assert.equal(notYetPorted.methodAllowed, false);
});

test('billing reads and owner subscription mutations are gated; AI-ledger POST is reserved', () => {
  for (const pathname of ['/api/billing/entitlements', '/api/billing/subscription']) {
    assert.equal(resolveEnabledRouteConfig({ pathname, method: 'GET', env: COMMON }), null);
    const ready = resolveEnabledRouteConfig({
      pathname, method: 'GET', env: enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED'),
    });
    assert.equal(ready.group, 'billing-read');
    assert.equal(ready.pathSupported, true);
    assert.equal(ready.methodAllowed, true);
    assert.equal(ready.ready, true);
  }

  const unsupportedEntitlementsPost = resolveEnabledRouteConfig({
    pathname: '/api/billing/entitlements',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED'),
  });
  assert.equal(unsupportedEntitlementsPost.group, 'billing-read');
  assert.equal(unsupportedEntitlementsPost.pathSupported, true);
  assert.equal(unsupportedEntitlementsPost.methodAllowed, false);

  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: COMMON,
  }), null);
  const subscriptionMutation = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED'),
  });
  assert.equal(subscriptionMutation.group, 'billing-read');
  assert.equal(subscriptionMutation.pathSupported, true);
  assert.equal(subscriptionMutation.methodAllowed, true);
  assert.equal(subscriptionMutation.ready, true);

  const ledgerPath = '/api/billing/ai-ledger';
  assert.equal(resolveEnabledRouteConfig({ pathname: ledgerPath, method: 'GET', env: COMMON }), null);
  const reservedPost = resolveEnabledRouteConfig({ pathname: ledgerPath, method: 'POST', env: COMMON });
  assert.equal(reservedPost.group, 'billing-read');
  assert.equal(reservedPost.enabled, false);
  assert.equal(reservedPost.pathSupported, true);
  assert.equal(reservedPost.methodAllowed, true);
  assert.equal(reservedPost.ready, false);

  const readyGet = resolveEnabledRouteConfig({
    pathname: ledgerPath, method: 'GET', env: enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED'),
  });
  assert.equal(readyGet.methodAllowed, true);
  const readyPost = resolveEnabledRouteConfig({
    pathname: ledgerPath, method: 'POST', env: enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED'),
  });
  assert.equal(readyPost.group, 'billing-read');
  assert.equal(readyPost.pathSupported, true);
  assert.equal(readyPost.methodAllowed, true);
  assert.equal(readyPost.ready, true);
});

test('backup export is opt-in and requires distinct valid encryption and signing keys', () => {
  const pathname = '/api/backup';
  assert.equal(resolveEnabledRouteConfig({ pathname, method: 'GET', env: COMMON }), null);
  const encryption = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
  const signing = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';
  const ready = resolveEnabledRouteConfig({
    pathname,
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: encryption,
      RECRUITOS_BACKUP_SIGNING_KEY: signing,
    }),
  });
  assert.equal(ready.group, 'backup-read');
  assert.equal(ready.pathSupported, true);
  assert.equal(ready.methodAllowed, true);
  assert.equal(ready.ready, true);

  const restoreReady = resolveEnabledRouteConfig({
    pathname: '/api/backup/restore',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: encryption,
      RECRUITOS_BACKUP_SIGNING_KEY: signing,
    }),
  });
  assert.equal(restoreReady.group, 'backup-read');
  assert.equal(restoreReady.pathSupported, true);
  assert.equal(restoreReady.methodAllowed, true);
  assert.equal(restoreReady.ready, true);
  const restoreWrongMethod = resolveEnabledRouteConfig({
    pathname: '/api/backup/restore',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: encryption,
      RECRUITOS_BACKUP_SIGNING_KEY: signing,
    }),
  });
  assert.equal(restoreWrongMethod.methodAllowed, false);


  const sameKey = resolveEnabledRouteConfig({
    pathname,
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: encryption,
      RECRUITOS_BACKUP_SIGNING_KEY: encryption,
    }),
  });
  assert.equal(sameKey.ready, false);
  assert.ok(sameKey.invalidBindings.includes('BACKUP_KEYS_MUST_BE_DISTINCT'));

  const missingKey = resolveEnabledRouteConfig({
    pathname,
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: encryption,
    }),
  });
  assert.equal(missingKey.ready, false);
  assert.ok(missingKey.missingBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));
});


test('documents reject malformed encryption keys before entering the Worker handler', () => {
  const invalid = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'not-a-32-byte-base64-key',
    }),
  });
  assert.equal(invalid.ready, false);
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));

  const valid = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    }),
  });
  assert.equal(valid.ready, true);
});

test('Preview document routes validate the Preview encryption key, not the Production key', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'POST',
    isPreview: true,
    env: {
      RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: 'invalid-preview-key',
    },
  });
  assert.equal(config.ready, false);
  assert.ok(config.invalidBindings.includes('RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY'));
});


test('document encryption keys reject noncanonical Base64 pad bits in Production and Preview', () => {
  const nonCanonicalKey = 'A'.repeat(42) + 'B=';

  const production = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', {
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: nonCanonicalKey,
    }),
  });
  assert.equal(production.ready, false);
  assert.ok(production.invalidBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));

  const preview = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    method: 'POST',
    isPreview: true,
    env: {
      RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: nonCanonicalKey,
    },
  });
  assert.equal(preview.ready, false);
  assert.ok(preview.invalidBindings.includes('RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY'));
});
