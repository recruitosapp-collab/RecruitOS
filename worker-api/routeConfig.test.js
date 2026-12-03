import test from 'node:test';
import assert from 'node:assert/strict';
import { previewWriteIsolationStatus, resolveEnabledRouteConfig } from './routeConfig.js';

const COMMON = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};

function enabled(flag, extra = {}) {
  return { ...COMMON, [flag]: 'true', ...extra };
}
function previewIsolationIdentityBinding({
  previewProjectRef = 'aaaaaaaaaaaaaaaaaaaa',
  previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  productionProjectRef = 'bbbbbbbbbbbbbbbbbbbb',
  productionTenantId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
} = {}) {
  return JSON.stringify({
    previewProjectRef,
    previewTenantId,
    productionProjectRef,
    productionTenantId,
    version: 1,
  });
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
    '/api/v1',
    '/api/integrations/api-keys',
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
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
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
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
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
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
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


test('health is opt-in and requires only the configured tenant and explicit allowed origins', () => {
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
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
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
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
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

test('Gemini consent routes do not require a Gemini provider secret and do not reserve the local Ollama path', () => {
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
  assert.equal(local, null);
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
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
    RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: previewIsolationIdentityBinding(),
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


test('billing reads use a tenant-bound Worker family while credit adjustments remain reserved when disabled', () => {
  const disabledGet = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription', method: 'GET', env: COMMON,
  });
  assert.equal(disabledGet, null);

  const disabledInvoiceList = resolveEnabledRouteConfig({
    pathname: '/api/billing/invoices', method: 'GET', env: COMMON,
  });
  assert.equal(disabledInvoiceList.group, 'billing-read');
  assert.equal(disabledInvoiceList.enabled, false);
  assert.equal(disabledInvoiceList.ready, false);

  const disabledPaymentEvidence = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree-payment-reconciliation', method: 'GET', env: COMMON,
  });
  assert.equal(disabledPaymentEvidence.group, 'billing-read');
  assert.equal(disabledPaymentEvidence.enabled, false);
  assert.equal(disabledPaymentEvidence.pathSupported, true);
  assert.equal(disabledPaymentEvidence.ready, false);

  const disabledAdjustment = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger', method: 'POST', env: COMMON,
  });
  assert.equal(disabledAdjustment.group, 'billing-read');
  assert.equal(disabledAdjustment.enabled, false);
  assert.equal(disabledAdjustment.pathSupported, true);
  assert.equal(disabledAdjustment.methodAllowed, true);
  assert.equal(disabledAdjustment.ready, false);

  const enabledEnv = enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED');
  for (const [pathname, method] of [
    ['/api/billing/entitlements', 'GET'],
    ['/api/billing/subscription', 'GET'],
    ['/api/billing/subscription', 'POST'],
    ['/api/billing/ai-ledger', 'GET'],
    ['/api/billing/ai-ledger', 'POST'],
    ['/api/billing/invoices', 'GET'],
    ['/api/billing/cashfree-payment-reconciliation', 'GET'],
    ['/api/billing/invoices/66666666-6666-4666-8666-666666666666', 'GET'],
  ]) {
    const config = resolveEnabledRouteConfig({ pathname, method, env: enabledEnv });
    assert.equal(config.group, 'billing-read');
    assert.equal(config.ready, true);
    assert.equal(config.methodAllowed, true);
  }

  const malformedInvoice = resolveEnabledRouteConfig({
    pathname: '/api/billing/invoices/not-a-uuid', method: 'GET', env: enabledEnv,
  });
  assert.equal(malformedInvoice.group, 'billing-read');
  assert.equal(malformedInvoice.pathSupported, false);
  assert.equal(malformedInvoice.ready, true);

  const unsupported = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger', method: 'DELETE', env: enabledEnv,
  });
  assert.equal(unsupported.group, 'billing-read');
  assert.equal(unsupported.methodAllowed, false);
  assert.deepEqual(unsupported.allowedMethods, ['GET', 'POST']);
  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription/extra', method: 'GET', env: enabledEnv,
  }), null);
});


test('Preview database-writing routes fail closed until both isolation layers are verified', () => {
  const previewBindings = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: '',
  };
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'PUT',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', previewBindings),
    isPreview: true,
  });
  assert.equal(config.ready, false);
  assert.ok(config.missingBindings.includes('RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE'));
  assert.ok(config.missingBindings.includes('RECRUITOS_TENANT_ID'));
  assert.ok(config.invalidBindings.includes('PREVIEW_PRODUCTION_TENANT_REFERENCE_INVALID'));
  assert.ok(config.missingBindings.includes('RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED'));
  assert.ok(config.missingBindings.includes('RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED'));
  assert.ok(config.missingBindings.includes('RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING'));
  assert.ok(config.invalidBindings.includes('PREVIEW_DATABASE_ISOLATION_NOT_VERIFIED'));
  assert.ok(config.invalidBindings.includes('PREVIEW_TENANT_ISOLATION_NOT_VERIFIED'));
});

test('Preview database-writing routes reject a Production-equivalent Supabase project even with attestations', () => {
  const previewUrl = 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co';
  const config = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger',
    method: 'POST',
    env: enabled('RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: previewUrl,
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: previewUrl,
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    }),
    isPreview: true,
  });
  assert.equal(config.ready, false);
  assert.ok(config.invalidBindings.includes('PREVIEW_SUPABASE_PROJECT_COLLISION'));
});

test('Preview database-writing routes become ready only with distinct database and explicit isolation attestations', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'PUT',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: previewIsolationIdentityBinding(),
    }),
    isPreview: true,
  });
  assert.equal(config.ready, true);
  assert.deepEqual(config.invalidBindings, []);
  assert.deepEqual(config.missingBindings, []);
});

test('Preview read-only routes remain available without write-isolation attestations', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'GET',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    }),
    isPreview: true,
  });
  assert.equal(config.ready, true);
  assert.deepEqual(config.invalidBindings, []);
});

test('Production database-writing routes are unaffected by Preview isolation attestations', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'PUT',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED'),
    isPreview: false,
  });
  assert.equal(config.ready, true);
  assert.deepEqual(config.invalidBindings, []);
});


test('Preview write routes reject custom Preview Supabase domains as unverifiable', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'PUT',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://preview-db.recruitos.example',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    }),
    isPreview: true,
  });
  assert.equal(config.ready, false);
  assert.ok(config.invalidBindings.includes('PREVIEW_SUPABASE_PROJECT_REFERENCE_UNVERIFIABLE'));
});

test('Preview write routes reject custom Production Supabase reference domains as unverifiable', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'PUT',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://production-db.recruitos.example',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    }),
    isPreview: true,
  });
  assert.equal(config.ready, false);
  assert.ok(config.invalidBindings.includes('PREVIEW_PRODUCTION_SUPABASE_PROJECT_REFERENCE_UNVERIFIABLE'));
});

test('Preview write routes reject non-standard ports on Supabase project URLs', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    method: 'PUT',
    env: enabled('RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co:8443',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    }),
    isPreview: true,
  });
  assert.equal(config.ready, false);
  assert.ok(config.invalidBindings.includes('PREVIEW_SUPABASE_URL_INVALID'));
});


test('shared Preview write-isolation status accepts only distinct canonical database and tenant identities with both attestations', () => {
  const status = previewWriteIsolationStatus({
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
    RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: previewIsolationIdentityBinding(),
  });
  assert.equal(status.ready, true);
  assert.deepEqual(status.codes, []);
});

test('shared Preview write-isolation status rejects missing, malformed or colliding tenant identities', () => {
  const common = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
  };
  const missing = previewWriteIsolationStatus(common);
  assert.ok(missing.codes.includes('PREVIEW_PRODUCTION_TENANT_REFERENCE_INVALID'));

  const malformed = previewWriteIsolationStatus({ ...common, RECRUITOS_TENANT_ID: 'not-a-tenant-uuid' });
  assert.ok(malformed.codes.includes('PREVIEW_PRODUCTION_TENANT_REFERENCE_INVALID'));

  const malformedPreview = previewWriteIsolationStatus({
    ...common,
    RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    RECRUITOS_PREVIEW_TENANT_ID: 'not-a-preview-tenant-uuid',
  });
  assert.ok(malformedPreview.codes.includes('PREVIEW_TENANT_ID_INVALID'));

  const collision = previewWriteIsolationStatus({
    ...common,
    RECRUITOS_TENANT_ID: common.RECRUITOS_PREVIEW_TENANT_ID,
  });
  assert.ok(collision.codes.includes('PREVIEW_TENANT_COLLISION'));
});

test('shared Preview write-isolation status reports collision and missing attestations without exposing URLs', () => {
  const status = previewWriteIsolationStatus({
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
  });
  assert.equal(status.ready, false);
  assert.ok(status.codes.includes('PREVIEW_SUPABASE_PROJECT_COLLISION'));
  assert.ok(status.codes.includes('PREVIEW_DATABASE_ISOLATION_NOT_VERIFIED'));
  assert.ok(status.codes.includes('PREVIEW_TENANT_ISOLATION_NOT_VERIFIED'));
  assert.equal(JSON.stringify(status).includes('aaaaaaaaaaaaaaaaaaaa'), false);
});


test('Preview write-isolation identity binding must match the exact current database and tenant identities', () => {
  const base = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
  };
  const matchingBinding = previewIsolationIdentityBinding();
  const accepted = previewWriteIsolationStatus({
    ...base,
    RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: matchingBinding,
  });
  assert.equal(accepted.ready, true);

  const missing = previewWriteIsolationStatus(base);
  assert.ok(missing.codes.includes('PREVIEW_ISOLATION_IDENTITY_BINDING_MISSING'));

  const malformed = previewWriteIsolationStatus({
    ...base,
    RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: '{"version":',
  });
  assert.ok(malformed.codes.includes('PREVIEW_ISOLATION_IDENTITY_BINDING_INVALID'));

  const extraField = previewWriteIsolationStatus({
    ...base,
    RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: JSON.stringify({
      ...JSON.parse(matchingBinding),
      approvedBy: 'unexpected',
    }),
  });
  assert.ok(extraField.codes.includes('PREVIEW_ISOLATION_IDENTITY_BINDING_INVALID'));

  for (const [label, overrides] of [
    ['Preview project', { previewProjectRef: 'cccccccccccccccccccc' }],
    ['Production project', { productionProjectRef: 'cccccccccccccccccccc' }],
    ['Preview tenant', { previewTenantId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }],
    ['Production tenant', { productionTenantId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }],
  ]) {
    const stale = previewWriteIsolationStatus({
      ...base,
      RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: previewIsolationIdentityBinding(overrides),
    });
    assert.ok(stale.codes.includes('PREVIEW_ISOLATION_IDENTITY_BINDING_MISMATCH'), label);
  }

  assert.equal(JSON.stringify(accepted).includes('aaaaaaaaaaaaaaaaaaaa'), false);
  assert.equal(JSON.stringify(accepted).includes('6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43'), false);
});
