import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const config = JSON.parse(fs.readFileSync(new URL('../wrangler.preview.jsonc', import.meta.url), 'utf8'));
const tenantRouteFlags = [
  'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
  'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED',
  'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
  'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
  'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
  'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED',
  'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED',
  'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED',
  'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED',
  'RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED',
  'RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED',
  'RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED',
  'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
];

test('keeps the stable workers.dev Preview while disabling public version Preview URLs', () => {
  assert.equal(config.workers_dev, true);
  assert.equal(config.preview_urls, false);
});

test('explicitly disables all 13 tenant-backed route families in the Preview config', () => {
  for (const flag of tenantRouteFlags) assert.equal(config.vars[flag], 'false', flag);
});

test('requires a non-secret HTTPS Production Supabase comparison reference', () => {
  const reference = new URL(config.vars.RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL);
  assert.equal(reference.protocol, 'https:');
  assert.equal(reference.pathname, '/');
  assert.equal(config.vars.RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE, 'true');
});

test('does not configure a non-existent separate AI-generation route flag', () => {
  assert.equal(Object.hasOwn(config.vars, 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED'), false);
});


test('marks the stable Worker as Preview so custom-domain requests retain Preview isolation', () => {
  assert.equal(config.vars.RECRUITOS_DEPLOYMENT_ENVIRONMENT, 'preview');
});
