import { AsyncLocalStorage } from 'node:async_hooks'
import { isValidTenantId } from './tenantContext.js'

const tenantAuthState = new AsyncLocalStorage()
const stateByTenant = new Map()
const activeContextsByTenant = new Map()
const initializationByTenant = new Map()
const maxCachedTenantAuthStates = 1000
function touchTenantAuthState(tenantId) {
  if (!stateByTenant.has(tenantId)) return
  const state = stateByTenant.get(tenantId)
  stateByTenant.delete(tenantId)
  stateByTenant.set(tenantId, state)
}
function evictInactiveTenantAuthStates() {
  if (stateByTenant.size <= maxCachedTenantAuthStates) return
  for (const tenantId of stateByTenant.keys()) {
    if (stateByTenant.size <= maxCachedTenantAuthStates) break
    if (activeContextsByTenant.has(tenantId) || initializationByTenant.has(tenantId)) continue
    stateByTenant.delete(tenantId)
  }
}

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
  touchTenantAuthState(tenantId)
  evictInactiveTenantAuthStates()
  return stateByTenant.get(tenantId)
}

export async function runWithTenantAuthState(tenantId, seedOrLoader, callback) {
  if (typeof callback !== 'function') throw new TypeError('Tenant auth callback must be a function.')
  if (!isValidTenantId(tenantId)) throw new TypeError('A valid tenant UUID is required.')
  const activeContext = tenantAuthState.getStore()
  if (activeContext?.tenantId === tenantId) return callback()
  const activeCount = activeContextsByTenant.get(tenantId) || 0
  activeContextsByTenant.set(tenantId, activeCount + 1)
  try {
    let state = stateByTenant.get(tenantId)
    if (activeCount === 0 || !state) {
      let initialization = initializationByTenant.get(tenantId)
      if (!initialization) {
        initialization = (async () => {
          const seed = typeof seedOrLoader === 'function' ? await seedOrLoader() : seedOrLoader
          const existed = stateByTenant.has(tenantId)
          const current = getTenantAuthState(tenantId, seed)
          if (existed && seed) {
            current.users = Array.isArray(seed.users) ? seed.users : []
            current.sessions = seed.sessions instanceof Map ? seed.sessions : new Map()
            current.roles = Array.isArray(seed.roles) ? seed.roles : []
            current.loginAttempts = seed.loginAttempts instanceof Map ? seed.loginAttempts : new Map()
          }
          return current
        })()
        initializationByTenant.set(tenantId, initialization)
      }
      try { state = await initialization }
      finally { if (initializationByTenant.get(tenantId) === initialization) initializationByTenant.delete(tenantId) }
    } else {
      const initialization = initializationByTenant.get(tenantId)
      if (initialization) state = await initialization
    }
    return await tenantAuthState.run(Object.freeze({ tenantId, state }), callback)
  } finally {
    const remaining = (activeContextsByTenant.get(tenantId) || 1) - 1
    if (remaining <= 0) activeContextsByTenant.delete(tenantId)
    else activeContextsByTenant.set(tenantId, remaining)
    evictInactiveTenantAuthStates()
  }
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
  activeContextsByTenant.clear()
  initializationByTenant.clear()
}


/**
 * A request-context-aware proxy for legacy auth-state references.
 * Array/Map operations resolve against the current tenant state at access time.
 * Outside tenant context they resolve to the supplied legacy fallback.
 */
export function createTenantAuthStateProxy(key, fallback) {
  if (!['users', 'sessions', 'roles', 'loginAttempts'].includes(key)) throw new TypeError('Unsupported tenant auth state key.')
  const fallbackValue = fallback && typeof fallback === 'object' && key in fallback ? fallback[key] : fallback
  const isMap = fallbackValue instanceof Map
  const target = isMap ? new Map() : []
  const resolve = () => {
    const context = tenantAuthState.getStore()
    if (context) return context.state[key]
    return fallback && typeof fallback === 'object' && key in fallback ? fallback[key] : fallback
  }
  return new Proxy(target, {
    get(_target, property) {
      const value = resolve()
      if (isMap) {
        const member = Reflect.get(value, property, value)
        return typeof member === 'function' ? member.bind(value) : member
      }
      return Reflect.get(value, property, value)
    },
    set(_target, property, next) {
      const value = resolve()
      return Reflect.set(value, property, next, value)
    },
    deleteProperty(_target, property) {
      return Reflect.deleteProperty(resolve(), property)
    },
    ownKeys() { return Reflect.ownKeys(resolve()) },
    getOwnPropertyDescriptor(_target, property) {
      const descriptor = Object.getOwnPropertyDescriptor(resolve(), property)
      return descriptor ? (property === 'length' && !isMap ? descriptor : { ...descriptor, configurable: true }) : undefined
    },
    has(_target, property) { return property in resolve() },
  })
}

export function replaceTenantAuthStateValue(key, value, fallbackState) {
  if (!['users', 'sessions', 'roles', 'loginAttempts'].includes(key)) throw new TypeError('Unsupported tenant auth state key.')
  const context = tenantAuthState.getStore()
  if (context) context.state[key] = value
  else fallbackState[key] = value
  return value
}
