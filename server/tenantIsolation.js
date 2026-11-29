/**
 * RecruitOS currently runs one configured tenant per API process.
 * Never derive the active tenant from client-controlled headers.
 */
export function resolveRequestTenant(request, configuredTenantId) {
  const configured = String(configuredTenantId || '').trim()
  const requested = String(request?.headers?.['x-tenant-id'] || '').trim()
  if (requested && requested !== configured) {
    return { tenantId: configured, error: 'Tenant context cannot be changed by the client.' }
  }
  return { tenantId: configured, error: null }
}

const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Resolve the one tenant pinned to a Node API process. Development may use the
 * explicit local fixture ID; production must never silently fall back to it.
 */
export function resolveConfiguredTenantId(value, { nodeEnv = 'development', defaultTenantId = '', requireExplicit = false } = {}) {
  const configured = String(value || '').trim().toLowerCase()
  if (requireExplicit || nodeEnv === 'production') {
    if (!TENANT_UUID.test(configured)) {
      throw new Error('Cloud-backed or production RecruitOS API requires RECRUITOS_TENANT_ID to be explicitly configured as a valid UUID.')
    }
    return configured
  }
  const tenant = configured || String(defaultTenantId || '').trim().toLowerCase()
  if (tenant && !TENANT_UUID.test(tenant)) throw new Error('Configured RecruitOS tenant ID must be a valid UUID.')
  return tenant
}
