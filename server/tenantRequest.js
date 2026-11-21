import { runWithTenant } from './tenantContext.js'
import { runWithTenantAuthState } from './tenantAuthState.js'
import { resolveTenantMembership } from './tenantAccess.js'

const tenantHeader = 'x-recruitos-tenant-id'
const tenantScopedPrefixes = ['/api/workspace', '/api/documents', '/api/roles', '/api/users', '/api/settings', '/api/audit', '/api/backup', '/api/ai/']
const bypassPrefixes = ['/api/auth/', '/api/platform/', '/api/health']

export function isTenantScopedPath(pathname) {
  return tenantScopedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`))
}

export function createTenantRequestHandler({ supabase, authenticate, loadTenantAuthState, required = true, handler }) {
  if (typeof authenticate !== 'function' || typeof handler !== 'function') throw new TypeError('authenticate and handler callbacks are required.')
  return async (request, response) => {
    const pathname = new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname
    const requestedTenantId = request.headers[tenantHeader]
    const isScoped = isTenantScopedPath(pathname)
    const bypass = bypassPrefixes.some((prefix) => pathname.startsWith(prefix))

    if (bypass || !isScoped) return handler(request, response)
    if (!requestedTenantId) {
      if (required) {
        response.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        return response.end(JSON.stringify({ error: 'Tenant context is required. Select a workspace and retry.' }))
      }
      return handler(request, response)
    }

    const actor = authenticate(request)
    const resolved = await resolveTenantMembership({ supabase, actor, requestedTenantId })
    if (!resolved.ok) {
      response.writeHead(resolved.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      return response.end(JSON.stringify({ error: resolved.error }))
    }
    return runWithTenant(resolved.tenantId, async () => {\n      const seed = typeof loadTenantAuthState === 'function' ? await loadTenantAuthState(resolved.tenantId) : undefined\n      return runWithTenantAuthState(resolved.tenantId, seed, () => handler(request, response))\n    })
  }
}
