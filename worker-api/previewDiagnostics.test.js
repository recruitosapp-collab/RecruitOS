import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPreviewDiagnostics } from './previewDiagnostics.js';

const previewOrigin = 'https://recruitos-platform-preview.recruitos-app.workers.dev';

test('health-only Preview reports platform-admin routes disabled and ready=false', () => {
  const result = buildPreviewDiagnostics({
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_PREVIEW_ALLOWED_ORIGINS: previewOrigin,
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  }, previewOrigin);
  assert.equal(result.healthReady, true);
  assert.equal(result.platformAdminRoutesEnabled, false);
  assert.equal(result.platformAdminReady, false);
  assert.equal(result.localAiCompatibilityRoutesEnabled, false);
  assert.equal(result.legacyFallbackDisabled, true);
  assert.equal(result.productionBindingsPresent, false);
});

test('enabling platform-admin routes without isolated Preview identity fails readiness', () => {
  const result = buildPreviewDiagnostics({
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_ALLOWED_ORIGINS: previewOrigin,
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  }, previewOrigin);
  assert.equal(result.platformAdminRoutesEnabled, true);
  assert.equal(result.platformAdminReady, false);
  assert.ok(result.missingBindings.includes('PREVIEW_PLATFORM_ADMIN_ISOLATION_GATE'));
});

test('platform-admin readiness depends on tenant isolation, not the auth-route feature flag', () => {
  const result = buildPreviewDiagnostics({
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_ALLOWED_ORIGINS: previewOrigin,
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  }, previewOrigin);
  assert.equal(result.tenantIsolationReady, true);
  assert.equal(result.authRoutesEnabled, false);
  assert.equal(result.platformAdminRoutesEnabled, true);
  assert.equal(result.platformAdminReady, true);
});
