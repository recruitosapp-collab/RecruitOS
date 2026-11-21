import { AsyncLocalStorage } from 'node:async_hooks'
import { isValidTenantId } from './tenantContext.js'

const tenantAuthState = new AsyncLocalStorage()
const stateByTenant = new Map()

function makeState(seed = {}) {
  return {
    users: Array.isArray(seed.users) ? seed.users : [],
    sessions: seed.sessions instanceof Map ? seed.sessions : new Map(),
    roles: Array.isArray(seed.roles) ? seed.roles : [],
    loginAttempts: seed.loginAttempts instanceof Map ? seed.loginAttempts : new Map(),
  }
}

/**
 * Tenant-keyed auth state container. No state is shared across tenant contexts.
 * The state must be loaded from tenant-scoped persistence by the caller.
 */
export function getTenantAuthState(tenantId, seed) {
  if (!isValidTenantId(tenantId)) throw new TypeError('A valid tenant UUID is required.')
  if (!stateByTenant.has(tenantId)) stateByTenant.set(tenantId, makeState(seed))
  return stateByTenant.get(tenantId)
}

export function runWithTenantAuthState(tenantId, seed, callback) {
  if (typeof callback !== 'function') throw new TypeError('Tenant auth callback must be a function.')
  const state = getTenantAuthState(tenantId, seed)
  return tenantAuthState.run(Object.freeze({ tenantId, state }), callback)
}

export function currentTenantAuthState() {
  const context = tenantAuthState.getStore()
  if (!context) throw new Error('Tenant auth state is unavailable outside a tenant context.')
  return context.state
}

export function clearTenantAuthState(tenantId) {
  if (!isValidTenantId(tenantId)) throw new TypeError('A valid tenant UUID is required.')
  return stateByTenant.delete(tenantId)
}

export function clearAllTenantAuthStateForTests() {
  stateByTenant.clear()
}
