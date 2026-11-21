# Tenant request context integration (foundation)

## Request selection
Tenant-scoped API paths accept the `x-recruitos-tenant-id` request header. The middleware loads tenant-specific authentication state first, then authenticates the request within that tenant context, validates that the selected tenant exists and is active, checks the user's active membership, and only then invokes the API handler.

Scoped paths currently include workspace, documents, roles, users, settings, audit, backups, and AI APIs. Auth, Platform Admin, and health routes bypass tenant selection.

## Authentication ordering
For scoped requests, the order is:
1. Require a tenant header when strict mode is enabled.
2. Establish a request-scoped tenant context.
3. Load tenant auth state (users, sessions, roles, and login attempts).
4. Authenticate using that tenant's auth-state proxy.
5. Verify active tenant status and active membership in the platform registry.
6. Run the endpoint handler only after authorization succeeds.

This prevents scoped endpoint authentication from consulting the legacy global auth-state fallback when tenant context is selected.

## Strict mode
Set `RECRUITOS_REQUIRE_TENANT_CONTEXT=true` to reject requests to scoped APIs when the tenant header is absent. Without this flag, legacy requests without the header continue to use the configured legacy tenant for compatibility.

## Remaining limitations
This is still a security foundation, not complete production-ready tenant isolation:
- `/api/auth/setup`, `/api/auth/login`, `/api/auth/session`, and logout are not yet integrated with tenant provisioning and tenant selection.
- Tenant creation, owner provisioning, invitation/acceptance, and membership creation need an end-to-end lifecycle.
- Existing startup and local-file persistence compatibility paths remain; multi-tenant production must use tenant-scoped cloud persistence and remove unsafe global fallbacks.
- Platform admin authentication and its global identity model require a dedicated review.
- Full API-level cross-tenant tests and cloud persistence tests are still required before enabling strict production onboarding.

Do not onboard real customers or deploy this branch as complete tenant isolation until the remaining lifecycle and persistence work is implemented and verified.

## Tests
Unit tests cover tenant route classification, membership authorization, unauthorized tenant selection, missing tenant context in strict mode, bypass routes, concurrent AsyncLocalStorage isolation, and selected-tenant authentication-state lookup.
