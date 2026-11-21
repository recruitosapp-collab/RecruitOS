import { AsyncLocalStorage } from 'node:async_hooks'

const tenantContext = new AsyncLocalStorage()
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isValidTenantId(value) {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function runWithTenant(tenantId, callback) {
  if (!isValidTenantId(tenantId)) throw new TypeError('A valid tenant UUID is required.')
  if (typeof callback !== 'function') throw new TypeError('Tenant callback must be a function.')
  return tenantContext.run(Object.freeze({ tenantId }), callback)
}

export function currentTenantId() {
  return tenantContext.getStore()?.tenantId ?? null
}

export function requireTenantId() {
  const id = currentTenantId()
  if (!id) throw new Error('Tenant context is missing; refusing tenant-scoped data access.')
  return id
}
