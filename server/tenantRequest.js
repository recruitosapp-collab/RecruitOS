import { randomUUID } from 'node:crypto'
import { isValidTenantId, runWithTenant } from './tenantContext.js'
import { runWithTenantAuthState } from './tenantAuthState.js'
import { resolveTenantMembership } from './tenantAccess.js'

const tenantHeader = 'x-recruitos-tenant-id'
const tenantScopedPrefixes = ['/api/workspace', '/api/documents', '/api/roles', '/api/users', '/api/settings', '/api/audit', '/api/backup', '/api/team', '/api/vendors', '/api/vendor', '/api/interviews', '/api/subscription', '/api/notifications', '/api/ai/']
const bypassPrefixes = ['/api/auth/', '/api/platform/', '/api/health']
const platformTenantPrefixes = ['/api/auth/', '/api/platform/']
const publicInvitationAcceptPath = '/api/team/invitations/accept'
const tenantUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isTenantScopedPath(pathname) {
  return tenantScopedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`))
}

function sendTenantError(response, status, error) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(process.env.NODE_ENV === 'production' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  })
  return response.end(JSON.stringify({ error }))
}

export function createTenantRequestHandler({ supabase, platformTenantId, authenticate, loadTenantAuthState, required = true, handler }) {
  if (typeof authenticate !== 'function' || typeof handler !== 'function') throw new TypeError('authenticate and handler callbacks are required.')
  return async (request, response) => {
    const startedAt = Date.now()
    const pathname = new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname
    const incomingRequestId = String(request.headers['x-request-id'] || '').trim()
    const requestId = /^[a-zA-Z0-9._-]{8,80}$/.test(incomingRequestId) ? incomingRequestId : randomUUID()
    response.setHeader('X-Request-Id', requestId)
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (process.env.NODE_ENV === 'production') response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    response.setHeader('Cache-Control', 'no-store')
    response.on('finish', () => console.info(JSON.stringify({ type: 'api_request', requestId, method: request.method, path: pathname, status: response.statusCode, durationMs: Date.now() - startedAt })))
    const rawRequestedTenantId = request.headers[tenantHeader]
    const requestedTenantId = typeof rawRequestedTenantId === 'string' ? rawRequestedTenantId.trim() : ''
    const isScoped = isTenantScopedPath(pathname)
    if (rawRequestedTenantId && (!requestedTenantId || !tenantUuidPattern.test(requestedTenantId))) return sendTenantError(response, 400, 'Tenant ID must be a valid UUID.')
    if (pathname.startsWith('/api/platform/') && requestedTenantId) {
      return sendTenantError(response, 400, 'Platform Admin routes cannot use a workspace tenant selector.')
    }
    const usesPlatformTenant = !requestedTenantId && platformTenantPrefixes.some((prefix) => pathname.startsWith(prefix))
    if (usesPlatformTenant && supabase) {
      if (!isValidTenantId(platformTenantId)) {
        return sendTenantError(response, 503, 'Platform Admin storage requires an explicit valid tenant ID.')
      }
      return runWithTenant(platformTenantId, () => runWithTenantAuthState(
        platformTenantId,
        () => typeof loadTenantAuthState === 'function' ? loadTenantAuthState(platformTenantId) : undefined,
        () => handler(request, response),
      ))
    }
    const bypass = bypassPrefixes.some((prefix) => pathname.startsWith(prefix)) || pathname === publicInvitationAcceptPath

    if (bypass || !isScoped) return handler(request, response)
    if (!requestedTenantId) {
      // Cloud-backed requests must never fall back to the legacy/global tenant store,
      // even if a deployment accidentally configures required=false.
      if (required || supabase) return sendTenantError(response, 400, 'Tenant context is required. Select a workspace and retry.')
      return handler(request, response)
    }

    // Load tenant auth state BEFORE authentication. This ensures session/user lookup
    // happens against the selected tenant's state, not a global fallback.
    return runWithTenant(requestedTenantId, async () => {
      return runWithTenantAuthState(requestedTenantId, () => typeof loadTenantAuthState === 'function' ? loadTenantAuthState(requestedTenantId) : undefined, async () => {
        const actor = await authenticate(request)
        const resolved = await resolveTenantMembership({ supabase, actor, requestedTenantId })
        if (!resolved.ok) return sendTenantError(response, resolved.status, resolved.error)
        if (resolved.tenantId !== requestedTenantId) return sendTenantError(response, 403, 'Tenant membership does not match the selected workspace.')
        request.tenantEntitlements = resolved.entitlements || null
        if (actor?.roleId === 'vendor' || actor?.vendorRecordId) {
          const vendorReadOnlyPaths = pathname === '/api/workspace' || pathname === '/api/documents' || pathname === '/api/notifications'
          if (request.method !== 'GET' || !vendorReadOnlyPaths) return sendTenantError(response, 403, 'Vendor accounts are restricted to read-only vendor workspace access. The vendor portal feature is not enabled for this route yet.')
        }
        // Keep billing/subscription APIs reachable so an expired or suspended workspace can recover.
        const billingRecoveryPath = pathname === '/api/subscription' || pathname.startsWith('/api/subscription/')
        if (!billingRecoveryPath && resolved.entitlements?.workspaceAccessEnabled === false) {
          return sendTenantError(response, 402, 'Workspace access is paused because the subscription is inactive or expired. Open Billing to renew or change the plan.')
        }
        if (pathname.startsWith('/api/ai/') && !resolved.entitlements?.aiSuiteEnabled) {
          return sendTenantError(response, 403, 'AI Suite is not included in the current plan or subscription. Upgrade the workspace plan to continue.')
        }
        return handler(request, response)
      })
    })
  }
}
