import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const PRODUCTION = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const PREVIEW = {
  RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
  RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
  RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
};

test('Gemini generation is centrally reserved and disabled by default', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: PRODUCTION,
  });
  assert.equal(config.group, 'ai-generation');
  assert.equal(config.enabled, false);
  assert.equal(config.ready, false);
});

test('Gemini generation requires the production Gemini secret before becoming ready', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: { ...PRODUCTION, RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true' },
  });
  assert.ok(config.missingBindings.includes('GEMINI_API_KEY'));
  assert.equal(config.ready, false);
});

test('Gemini generation becomes ready only with a tenant-bound Supabase and Gemini secret', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: {
      ...PRODUCTION,
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      GEMINI_API_KEY: 'server-only-test-key',
    },
  });
  assert.equal(config.group, 'ai-generation');
  assert.equal(config.ready, true);
});

test('Preview Gemini generation requires its Preview-specific secret, never the production key', () => {
  const base = {
    ...PREVIEW,
    RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    GEMINI_API_KEY: 'production-key-must-not-be-used',
  };
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: base,
    isPreview: true,
  });
  assert.ok(missing.missingBindings.includes('RECRUITOS_PREVIEW_GEMINI_API_KEY'));
  assert.equal(missing.ready, false);

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate',
    method: 'POST',
    env: { ...base, RECRUITOS_PREVIEW_GEMINI_API_KEY: 'preview-only-test-key' },
    isPreview: true,
  });
  assert.equal(ready.ready, true);
});

test('Unimplemented AI and billing paths are reserved while their route family is disabled', () => {
  for (const pathname of ['/api/ai/consent', '/api/billing/unknown-provider-action']) {
    const config = resolveEnabledRouteConfig({ pathname, method: 'POST', env: PRODUCTION });
    assert.equal(config.group, 'ai-billing-reserved');
    assert.equal(config.enabled, false);
    assert.equal(config.ready, false);
  }
});

test('Gemini generation allows only POST and does not broaden the route path', () => {
  const env = {
    ...PRODUCTION,
    RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    GEMINI_API_KEY: 'server-only-test-key',
  };
  const method = resolveEnabledRouteConfig({ pathname: '/api/ai/generate', method: 'GET', env });
  assert.equal(method.pathSupported, true);
  assert.equal(method.methodAllowed, false);
  const path = resolveEnabledRouteConfig({ pathname: '/api/ai/generate/extra', method: 'POST', env });
  assert.equal(path.group, 'ai-billing-reserved');
  assert.equal(path.pathSupported, false);
});


test('Gemini model discovery is GET-only and requires the same server-side key', () => {
  const env = {
    ...PRODUCTION,
    RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    GEMINI_API_KEY: 'server-only-test-key',
  };
  const models = resolveEnabledRouteConfig({ pathname: '/api/ai/models', method: 'GET', env });
  assert.equal(models.group, 'ai-generation');
  assert.equal(models.ready, true);
  assert.equal(models.methodAllowed, true);
  const wrongMethod = resolveEnabledRouteConfig({ pathname: '/api/ai/models', method: 'POST', env });
  assert.equal(wrongMethod.methodAllowed, false);
});
