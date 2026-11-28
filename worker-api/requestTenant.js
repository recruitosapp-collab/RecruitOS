const TENANT_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TENANT_HEADER = 'x-recruitos-tenant-id';

export function normalizeTenantId(value) {
  const tenantId = String(value || '').trim();
  return TENANT_UUID_PATTERN.test(tenantId) ? tenantId.toLowerCase() : '';
}

/**
 * Resolve one tenant for the lifetime of a Worker request.
 *
 * The selector header is an untrusted tenant hint, never an authorization
 * credential. Every tenant-backed handler must still validate the session
 * against the selected tenant's durable session and membership stores.
 */
export function resolveRequestTenant({
  request,
  env = {},
  isPreview = false,
  previewTenantId = '',
  productionTenantId = '',
} = {}) {
  if (!request?.headers || typeof request.headers.get !== 'function') {
    throw new TypeError('A Fetch Request is required to resolve tenant context.');
  }

  const selector = request.headers.get(TENANT_HEADER);
  const pathname = new URL(request.url).pathname;
  const configuredPreviewTenantId = normalizeTenantId(previewTenantId);
  const configuredProductionTenantId = normalizeTenantId(productionTenantId);
  if (!isPreview && configuredPreviewTenantId && configuredProductionTenantId === configuredPreviewTenantId) {
    return {
      ok: false,
      status: 503,
      code: 'PREVIEW_TENANT_CONFIGURATION_COLLISION',
      error: 'Production and Preview tenant bindings must be different.',
    };
  }

  if (selector !== null) {
    if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
      return {
        ok: false,
        status: 400,
        code: 'PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED',
        error: 'Public API tenant identity is resolved only from the verified bearer credential.',
      };
    }
    if (isPreview) {
      return {
        ok: false,
        status: 403,
        code: 'PREVIEW_TENANT_SELECTOR_FORBIDDEN',
        error: 'Preview requests cannot override their isolated tenant binding.',
      };
    }

    if (pathname === '/api/auth/setup' && request.method === 'POST') {
      return {
        ok: false,
        status: 400,
        code: 'TENANT_SELECTOR_NOT_ALLOWED',
        error: 'Owner setup uses the configured tenant and one-time setup credential.',
      };
    }

    if (pathname === '/api/platform-readiness') {
      return {
        ok: false,
        status: 400,
        code: 'TENANT_SELECTOR_NOT_ALLOWED',
        error: 'Platform readiness uses the configured tenant binding.',
      };
    }

    if (pathname === '/api/platform-admin' || pathname.startsWith('/api/platform-admin/')) {
      return {
        ok: false,
        status: 400,
        code: 'TENANT_SELECTOR_NOT_ALLOWED',
        error: 'Platform Admin requests use the configured administrator tenant.',
      };
    }

    if (pathname === '/api/billing/cashfree/webhook') {
      return {
        ok: false,
        status: 400,
        code: 'TENANT_SELECTOR_NOT_ALLOWED',
        error: 'Payment webhooks must resolve their tenant from the verified payment reference.',
      };
    }

    if (env.RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED !== 'true') {
      return {
        ok: false,
        status: 403,
        code: 'TENANT_SELECTION_DISABLED',
        error: 'Request tenant selection is not enabled for this environment.',
      };
    }

    const tenantId = normalizeTenantId(selector);
    if (!tenantId) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_TENANT_SELECTOR',
        error: 'The request tenant selector must be a valid UUID.',
      };
    }
    if (configuredPreviewTenantId && tenantId === configuredPreviewTenantId) {
      return {
        ok: false,
        status: 403,
        code: 'PREVIEW_TENANT_SELECTOR_FORBIDDEN',
        error: 'The isolated Preview tenant cannot be selected from the production Worker.',
      };
    }

    return { ok: true, tenantId, source: 'request-header' };
  }

  const tenantId = normalizeTenantId(isPreview ? previewTenantId : productionTenantId);
  return {
    ok: true,
    tenantId,
    source: isPreview ? 'preview-binding' : 'environment-default',
  };
}

export { TENANT_HEADER };
