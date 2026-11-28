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
  CASHFREE_ENV: 'sandbox',
  GEMINI_API_KEY: 'test-gemini-secret',
};

const routeCases = [
  { group: 'auth', flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', path: '/api/auth/login', method: 'POST' },
  { group: 'documents', flag: 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED', path: '/api/documents', method: 'GET' },
  { group: 'backup', flag: 'RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED', path: '/api/backup', method: 'GET' },
  { group: 'data-migration', flag: 'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', path: '/api/data-migration/jobs', method: 'GET' },
  { group: 'data-migration', flag: 'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', path: '/api/data-migration/jobs/00000000-0000-4000-8000-000000000001/chunks', method: 'POST' },
  { group: 'data-migration', flag: 'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED', path: '/api/data-migration/jobs/00000000-0000-4000-8000-000000000001/events', method: 'GET' },
  { group: 'ai-generation', flag: 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED', path: '/api/ai/generate', method: 'POST' },
  { group: 'ai-resume-extraction', flag: 'RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED', path: '/api/ai/extract-resume', method: 'POST' },
  { group: 'ai-usage', flag: 'RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED', path: '/api/ai/usage', method: 'POST' },
  { group: 'platform-admin', flag: 'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED', path: '/api/platform-admin/workspaces', method: 'GET' },
  { group: 'workspace', flag: 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED', path: '/api/workspace', method: 'GET' },
  { group: 'team', flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED', path: '/api/roles', method: 'GET' },
  { group: 'settings', flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED', path: '/api/settings', method: 'GET' },
  { group: 'billing-lifecycle', flag: 'RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED', path: '/api/billing/subscription', method: 'GET' },
  { group: 'billing-lifecycle', flag: 'RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED', path: '/api/billing/subscription', method: 'POST' },
  { group: 'cashfree-webhook', flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED', path: '/api/billing/cashfree/webhook', method: 'POST' },
  { group: 'ai-credit-refund', flag: 'RECRUITOS_WORKER_AI_REFUND_ROUTES_ENABLED', path: '/api/billing/ai-credits/refund', method: 'POST' },
  { group: 'ai-credit-adjustment', flag: 'RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED', path: '/api/billing/ai-credits/admin-adjustment', method: 'POST' },
  { group: 'billing-read', flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED', path: '/api/billing/entitlements', method: 'GET' },
  { group: 'billing-read', flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED', path: '/api/billing/ai-ledger', method: 'GET' },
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

  const lifecycle = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true', CASHFREE_ENV: '', CASHFREE_CLIENT_ID: '', CASHFREE_CLIENT_SECRET: '' },
    tenantId,
  });
  assert.equal(lifecycle.group, 'billing-lifecycle');
  assert.equal(lifecycle.ready, true, 'trial/cancel/free actions must not require payment credentials');
  assert.deepEqual(lifecycle.missingBindings, []);

  const cashfree = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true', CASHFREE_CLIENT_SECRET: '' },
    tenantId,
  });
  assert.equal(cashfree.group, 'cashfree-webhook');
  assert.ok(cashfree.missingBindings.includes('CASHFREE_CLIENT_SECRET'));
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
  }), null);
  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/billing/entitlements',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' },
    tenantId,
  }).group, 'billing-read');
  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' },
    tenantId,
  }).group, 'billing-read');
  const unsupportedBillingReadMethod = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' },
    tenantId,
  });
  assert.equal(unsupportedBillingReadMethod.group, 'billing-read');
  assert.equal(unsupportedBillingReadMethod.ready, true, 'known billing-read paths stay in the Worker for a 405 response');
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


test('Worker resume text extraction requires Supabase but not a Gemini or Cashfree secret', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/ai/extract-resume',
    method: 'POST',
    env: {
      SUPABASE_URL: baseEnv.SUPABASE_URL,
      SUPABASE_SECRET_KEY: baseEnv.SUPABASE_SECRET_KEY,
      RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED: 'true',
    },
    tenantId,
  });
  assert.equal(result.group, 'ai-resume-extraction');
  assert.equal(result.ready, true);
  assert.deepEqual(result.missingBindings, []);
  assert.deepEqual(result.invalidBindings, []);
});

test('requires the Gemini Worker secret only for the AI generation route', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: {
      SUPABASE_URL: baseEnv.SUPABASE_URL,
      SUPABASE_SECRET_KEY: baseEnv.SUPABASE_SECRET_KEY,
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    },
    tenantId,
  });
  assert.equal(missing.group, 'ai-generation');
  assert.equal(missing.ready, false);
  assert.deepEqual(missing.missingBindings, ['GEMINI_API_KEY']);
  assert.equal(JSON.stringify(missing).includes('test-gemini-secret'), false);
});


test('subscription lifecycle does not require Cashfree credentials', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: {
      SUPABASE_URL: baseEnv.SUPABASE_URL,
      SUPABASE_SECRET_KEY: baseEnv.SUPABASE_SECRET_KEY,
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      CASHFREE_ENV: '',
      CASHFREE_CLIENT_ID: '',
      CASHFREE_CLIENT_SECRET: '',
    },
    tenantId,
  });
  assert.equal(result.group, 'billing-lifecycle');
  assert.equal(result.ready, true);
  assert.deepEqual(result.missingBindings, []);
});

test('Cashfree webhook requires explicit sandbox mode and both provider bindings', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: {
      SUPABASE_URL: baseEnv.SUPABASE_URL,
      SUPABASE_SECRET_KEY: baseEnv.SUPABASE_SECRET_KEY,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      CASHFREE_CLIENT_ID: 'test-client',
      CASHFREE_CLIENT_SECRET: 'test-secret',
    },
    tenantId: '',
  });
  assert.equal(missing.group, 'cashfree-webhook');
  assert.equal(missing.ready, false);
  assert.deepEqual(missing.missingBindings, ['CASHFREE_ENV']);
  assert.equal(missing.missingBindings.includes('RECRUITOS_TENANT_ID'), false);

  const wrongMode = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true', CASHFREE_ENV: 'production' },
    tenantId: '',
  });
  assert.deepEqual(wrongMode.invalidBindings, ['CASHFREE_ENV']);
});

test('owner AI refund route requires tenant-bound Supabase but no payment-provider secret', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-credits/refund',
    method: 'POST',
    env: {
      SUPABASE_URL: baseEnv.SUPABASE_URL,
      SUPABASE_SECRET_KEY: baseEnv.SUPABASE_SECRET_KEY,
      RECRUITOS_WORKER_AI_REFUND_ROUTES_ENABLED: 'true',
    },
    tenantId,
  });
  assert.equal(result.group, 'ai-credit-refund');
  assert.equal(result.ready, true);
});


test('keeps unsupported methods on enabled route families inside the Worker', () => {
  const cases = [
    { group: 'auth', flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED', path: '/api/auth/login', method: 'GET' },
    { group: 'team', flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED', path: '/api/audit', method: 'POST' },
    { group: 'billing-lifecycle', flag: 'RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED', path: '/api/billing/subscription', method: 'DELETE' },
    { group: 'cashfree-webhook', flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED', path: '/api/billing/cashfree/webhook', method: 'GET' },
    { group: 'ai-credit-refund', flag: 'RECRUITOS_WORKER_AI_REFUND_ROUTES_ENABLED', path: '/api/billing/ai-credits/refund', method: 'GET' },
    { group: 'ai-resume-extraction', flag: 'RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED', path: '/api/ai/extract-resume', method: 'GET' },
    { group: 'ai-credit-adjustment', flag: 'RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED', path: '/api/billing/ai-credits/admin-adjustment', method: 'GET' },
  ];
  for (const route of cases) {
    const result = resolveEnabledRouteConfig({
      pathname: route.path,
      method: route.method,
      env: { ...baseEnv, [route.flag]: 'true' },
      tenantId,
    });
    assert.equal(result?.group, route.group, route.path + ' ' + route.method);
    assert.equal(result?.ready, true, route.path + ' ' + route.method);
  }
});

test('uses the adjustment handler for the legacy POST while preserving the exact GET billing-read route', () => {
  const env = {
    ...baseEnv,
    RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
  };
  const read = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger', method: 'GET', env, tenantId,
  });
  const legacyWrite = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger', method: 'POST', env, tenantId,
  });
  assert.equal(read?.group, 'billing-read');
  assert.equal(legacyWrite?.group, 'ai-credit-adjustment');
});

test('does not match an unsupported method when its route family flag is disabled', () => {
  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/auth/login',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'false' },
    tenantId,
  }), null);
});


test('Gemini model discovery shares the generation route secret and tenant requirements', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/ai/models',
    method: 'GET',
    env: {
      SUPABASE_URL: baseEnv.SUPABASE_URL,
      SUPABASE_SECRET_KEY: baseEnv.SUPABASE_SECRET_KEY,
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    },
    tenantId,
  });
  assert.equal(missing?.group, 'ai-generation');
  assert.equal(missing?.ready, false);
  assert.deepEqual(missing?.missingBindings, ['GEMINI_API_KEY']);

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/ai/models',
    method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true' },
    tenantId,
  });
  assert.equal(ready?.group, 'ai-generation');
  assert.equal(ready?.ready, true);
});

test('unsupported methods on Gemini model discovery remain in the enabled Worker route family', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/ai/models',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true' },
    tenantId,
  });
  assert.equal(result?.group, 'ai-generation');
  assert.equal(result?.ready, true);
});

test('data migration routes require tenant, encryption and archive signing configuration', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/data-migration/jobs', method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true', RECRUITOS_DOCUMENT_ENCRYPTION_KEY: '', RECRUITOS_BACKUP_SIGNING_KEY: '' },
    tenantId,
  });
  assert.equal(missing.group, 'data-migration');
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
  assert.ok(missing.missingBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));
  const ready = resolveEnabledRouteConfig({
    pathname: '/api/data-migration/jobs', method: 'GET',
    env: { ...baseEnv, RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true' }, tenantId,
  });
  assert.equal(ready.ready, true);
});
