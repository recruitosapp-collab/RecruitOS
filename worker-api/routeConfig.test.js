import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const baseEnv = {
  SUPABASE_URL: 'https://recruitos-staging.supabase.co',
  SUPABASE_SECRET_KEY: 'server-only-test-secret',
  RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'test-encryption-key',
  RECRUITOS_BACKUP_SIGNING_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  CASHFREE_CLIENT_ID: 'test-cashfree-client',
  CASHFREE_CLIENT_SECRET: 'test-cashfree-secret',
  CASHFREE_WEBHOOK_SECRET: 'test-cashfree-webhook-secret',
  CASHFREE_ENV: 'sandbox',
  GEMINI_API_KEY: 'fake-gemini-secret',
  RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
};

const routeCases = [
  { group: 'auth', flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', path: '/api/auth/login', method: 'POST' },
  { group: 'documents', flag: 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', path: '/api/documents', method: 'GET' },
  { group: 'backup', flag: 'RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED', path: '/api/backup', method: 'GET' },
  { group: 'ai-usage', flag: 'RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED', path: '/api/ai/usage', method: 'POST' },
  { group: 'platform-admin', flag: 'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED', path: '/api/platform-admin/workspaces', method: 'GET' },
  { group: 'workspace', flag: 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', path: '/api/workspace', method: 'GET' },
  { group: 'team', flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED', path: '/api/roles', method: 'GET' },
  { group: 'settings', flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', path: '/api/settings', method: 'GET' },
  { group: 'ai-generation', flag: 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED', path: '/api/ai/generate', method: 'POST' },
  { group: 'ai-billing', flag: 'RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED', path: '/api/billing/entitlements', method: 'GET' },
  { group: 'cashfree', flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED', path: '/api/billing/cashfree/webhook', method: 'POST' },
  { group: 'billing-read', flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED', path: '/api/billing/entitlements', method: 'GET' },
  { group: 'public-api', flag: 'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED', path: '/api/v1/requirements', method: 'GET' },
  { group: 'public-api', flag: 'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED', path: '/api/integrations/data-migration/jobs', method: 'GET' },
];

test('recognizes every enabled Worker-native route group and accepts complete configuration', () => {
  for (const route of routeCases) {
    const result = resolveEnabledRouteConfig({
      pathname: route.path,
      method: route.method,
      env: { ...baseEnv, [route.flag]: 'true' },
      tenantId,
    });
    assert.equal(result?.group, route.group, route.group);
    assert.equal(result?.ready, true, route.group);
    assert.deepEqual(result?.missingBindings, [], route.group);
    assert.deepEqual(result?.invalidBindings, [], route.group);
  }
});

test('fails closed with binding names when any enabled route lacks shared configuration', () => {
  for (const route of routeCases) {
    const result = resolveEnabledRouteConfig({
      pathname: route.path,
      method: route.method,
      env: { [route.flag]: 'true' },
      tenantId,
    });
    assert.equal(result?.group, route.group, route.group);
    assert.equal(result?.ready, false, route.group);
    assert.ok(result?.missingBindings.includes('SUPABASE_URL'), route.group);
    assert.ok(result?.missingBindings.includes('SUPABASE_SECRET_KEY'), route.group);
    assert.deepEqual(result?.invalidBindings, [], route.group);
    assert.equal(JSON.stringify(result).includes('test-secret'), false);
  }
});

test('requires encryption and Cashfree credentials only for the route groups that use them', () => {
  const documents = resolveEnabledRouteConfig({
    pathname: '/api/documents',
    env: { ...baseEnv, RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true', RECRUITOS_DOCUMENT_ENCRYPTION_KEY: '' },
    tenantId,
  });
  assert.ok(documents.missingBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));

  const backup = resolveEnabledRouteConfig({
    pathname: '/api/backup/restore',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true', RECRUITOS_DOCUMENT_ENCRYPTION_KEY: '' },
    tenantId,
  });
  assert.ok(backup.missingBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));

  const cashfree = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true', CASHFREE_CLIENT_SECRET: '', CASHFREE_ENV: '', CASHFREE_WEBHOOK_SECRET: '' },
    tenantId,
  });
  assert.equal(cashfree.group, 'cashfree');
  assert.ok(cashfree.missingBindings.includes('CASHFREE_CLIENT_SECRET'));
  assert.ok(cashfree.missingBindings.includes('CASHFREE_ENV'));
  assert.ok(cashfree.missingBindings.includes('CASHFREE_WEBHOOK_SECRET'));

  const gemini = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate', method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true', GEMINI_API_KEY: '' }, tenantId,
  });
  assert.ok(gemini.missingBindings.includes('GEMINI_API_KEY'));

  const productionCashfree = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook', method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true', CASHFREE_ENV: 'production' }, tenantId,
  });
  assert.ok(productionCashfree.invalidBindings.includes('CASHFREE_ENV'));
});

test('rejects malformed Supabase origins and tenant identifiers without exposing values', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    env: {
      RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'http://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'do-not-return-this-secret',
    },
    tenantId: 'not-a-uuid',
  });
  assert.deepEqual(result.invalidBindings, ['SUPABASE_URL', 'RECRUITOS_TENANT_ID']);
  assert.deepEqual(result.missingBindings, []);
  assert.equal(JSON.stringify(result).includes('do-not-return-this-secret'), false);
});

test('uses the Preview tenant binding name when the request-scoped Preview tenant is absent', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/settings',
    isPreview: true,
    env: { ...baseEnv, RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true' },
    tenantId: '',
  });
  assert.ok(result.missingBindings.includes('RECRUITOS_PREVIEW_TENANT_ID'));
});

test('does not validate disabled routes or similarly prefixed unrelated paths', () => {
  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/workspace',
    env: { RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'false' },
    tenantId: '',
  }), null);

  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/documents-evil',
    env: { RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true' },
    tenantId,
  }), null);

  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: {
      ...baseEnv,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'false',
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
    },
    tenantId,
  }).group, 'billing-read');
});


test('requires a canonical 32-byte backup signing secret only for backup routes', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/backup',
    env: { ...baseEnv, RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true', RECRUITOS_BACKUP_SIGNING_KEY: '' },
    tenantId,
  });
  assert.ok(missing.missingBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));

  const invalid = resolveEnabledRouteConfig({
    pathname: '/api/backup/restore',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true', RECRUITOS_BACKUP_SIGNING_KEY: 'not-a-key' },
    tenantId,
  });
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));
  assert.equal(JSON.stringify(invalid).includes('not-a-key'), false);

  const valid = resolveEnabledRouteConfig({
    pathname: '/api/backup',
    env: { ...baseEnv, RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true' },
    tenantId,
  });
  assert.equal(valid.ready, true);
});


test('requires a canonical 32-byte webhook encryption key only for webhook management routes', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true', RECRUITOS_WEBHOOK_ENCRYPTION_KEY: '' },
    tenantId,
  });
  assert.ok(missing.missingBindings.includes('RECRUITOS_WEBHOOK_ENCRYPTION_KEY'));

  const invalid = resolveEnabledRouteConfig({
    pathname: '/api/integrations/webhooks',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true', RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'not-a-key' },
    tenantId,
  });
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_WEBHOOK_ENCRYPTION_KEY'));

  const api = resolveEnabledRouteConfig({
    pathname: '/api/v1/requirements',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true' },
    tenantId,
  });
  assert.equal(api.group, 'public-api');
  assert.equal(api.ready, true);
});


test('data migration adds document-encryption and archive-signing readiness only when its own flag is enabled', () => {
  const path = '/api/integrations/data-migration/jobs';
  const disabled = resolveEnabledRouteConfig({
    pathname: path,
    env: { ...baseEnv, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true', RECRUITOS_DOCUMENT_ENCRYPTION_KEY: '', RECRUITOS_BACKUP_SIGNING_KEY: '' },
    tenantId,
  });
  assert.equal(disabled.group, 'public-api');
  assert.equal(disabled.ready, true);

  const missing = resolveEnabledRouteConfig({
    pathname: path,
    env: { ...baseEnv, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true', RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true', RECRUITOS_DOCUMENT_ENCRYPTION_KEY: '', RECRUITOS_BACKUP_SIGNING_KEY: '' },
    tenantId,
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
  assert.ok(missing.missingBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));

  const invalid = resolveEnabledRouteConfig({
    pathname: path,
    env: { ...baseEnv, RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true', RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true', RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'not-base64', RECRUITOS_BACKUP_SIGNING_KEY: 'not-base64' },
    tenantId,
  });
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
  assert.ok(invalid.invalidBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));
});
