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
