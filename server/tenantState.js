import { currentTenantId, isValidTenantId } from './tenantContext.js'

function cloneState(value) {
  return structuredClone(value)
}

/**
 * Create a fail-closed registry for mutable tenant-local process state.
 * The registry deliberately has no default/global bucket: callers must supply
 * a validated tenant ID or run inside a tenant request context.
 */
export function createTenantStateRegistry(initialState, { resolveTenantId = currentTenantId } = {}) {
  const states = new Map()

  function stateForTenant(tenantId) {
    if (!isValidTenantId(tenantId)) throw new Error('A valid tenant context is required for tenant state.')
    if (!states.has(tenantId)) states.set(tenantId, cloneState(initialState))
    return states.get(tenantId)
  }

  return Object.freeze({
    get() {
      const tenantId = resolveTenantId()
      return stateForTenant(tenantId)
    },
    getForTenant(tenantId) {
      return stateForTenant(tenantId)
    },
    hasTenant(tenantId) {
      return isValidTenantId(tenantId) && states.has(tenantId)
    },
    clearTenant(tenantId) {
      if (!isValidTenantId(tenantId)) throw new Error('A valid tenant ID is required.')
      states.delete(tenantId)
    },
  })
}
