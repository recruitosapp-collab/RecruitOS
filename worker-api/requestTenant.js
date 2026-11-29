const TENANT_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TENANT_HEADER = 'x-recruitos-tenant-id';

export function normalizeTenantId(value) {
  const tenantId = String(value || '').trim();
  return TENANT_UUID_PATTERN.test(tenantId) ? tenantId.toLowerCase() : '';
}

function failure(status, code, error) {
  return { ok: false, status, code, error };
}

/**
 * Resolve one tenant for a Worker request.
 *
 * Preview always uses its dedicated Supabase project credentials and tenant
 * binding. Production tenant selection is an opt-in hint only; authenticated
 * handlers must still verify the durable session and active membership for
 * the selected tenant. Public API keys and payment webhooks use their own
 * verified tenant-resolution contracts.
 */
export function resolveRequestTenant({
  request,
  env = {},
  isPreview = false,
  previewTenantId = env.RECRUITOS_PREVIEW_TENANT_ID,
  productionTenantId = env.RECRUITOS_TENANT_ID,
} = {}) {
  if (!request?.headers || typeof request.headers.get !== 'function') {
    throw new TypeError('A Fetch Request is required to resolve tenant context.');
  }

  const configuredPreviewTenantId = normalizeTenantId(previewTenantId);
  const configuredProductionTenantId = normalizeTenantId(productionTenantId);
  if (isPreview && !configuredPreviewTenantId) {
    return failure(503, 'PREVIEW_TENANT_BINDING_MISSING', 'The isolated Preview tenant is not configured.');
  }
  if (isPreview && env.RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE === 'true'
    && !configuredProductionTenantId) {
    return failure(503, 'PRODUCTION_TENANT_BINDING_MISSING', 'Preview tenant isolation requires a valid production tenant reference.');
  }
  if (!isPreview && !configuredProductionTenantId) {
    return failure(503, 'PRODUCTION_TENANT_BINDING_MISSING', 'The production tenant is not configured.');
  }
  if (configuredPreviewTenantId && configuredProductionTenantId
    && configuredPreviewTenantId === configuredProductionTenantId) {
    return failure(503, 'TENANT_BINDING_COLLISION', 'Production and Preview tenant bindings must be different.');
  }

  const selector = request.headers.get(TENANT_HEADER);
  const pathname = new URL(request.url).pathname;
  if (selector !== null) {
    if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
      return failure(400, 'PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED', 'Public API tenant identity is resolved only from the verified bearer credential.');
    }
    if (isPreview) {
      return failure(403, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN', 'Preview requests cannot override their isolated tenant binding.');
    }
    if (pathname === '/api/auth/setup' || pathname === '/api/auth/setup-status') {
      return failure(400, 'TENANT_SELECTOR_NOT_ALLOWED', 'Workspace setup uses the configured tenant and cannot accept a tenant selector.');
    }
    if (pathname === '/api/platform-readiness') {
      return failure(400, 'TENANT_SELECTOR_NOT_ALLOWED', 'Platform readiness uses the configured tenant binding.');
    }
    if (pathname === '/api/platform-admin' || pathname.startsWith('/api/platform-admin/')) {
      return failure(400, 'TENANT_SELECTOR_NOT_ALLOWED', 'Platform Admin requests use the configured administrator tenant.');
    }
    if (pathname === '/api/billing/cashfree/webhook') {
      return failure(400, 'TENANT_SELECTOR_NOT_ALLOWED', 'Payment webhooks must resolve their tenant from the verified payment reference.');
    }
    if (env.RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED !== 'true') {
      return failure(403, 'TENANT_SELECTION_DISABLED', 'Request tenant selection is not enabled for this environment.');
    }
    if (!configuredPreviewTenantId) {
      return failure(503, 'PREVIEW_TENANT_BINDING_MISSING', 'Tenant selection requires the isolated Preview tenant binding.');
    }

    const tenantId = normalizeTenantId(selector);
    if (!tenantId) {
      return failure(400, 'INVALID_TENANT_SELECTOR', 'The request tenant selector must be a valid UUID.');
    }
    if (tenantId === configuredPreviewTenantId) {
      return failure(403, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN', 'The isolated Preview tenant cannot be selected from the production Worker.');
    }
    return { ok: true, tenantId, source: 'request-header' };
  }

  return {
    ok: true,
    tenantId: isPreview ? configuredPreviewTenantId : configuredProductionTenantId,
    source: isPreview ? 'preview-binding' : 'environment-default',
  };
}

export { TENANT_HEADER };
