# Tenant request context integration (foundation)

## Request selection
Tenant-scoped API paths accept the `x-recruitos-tenant-id` request header. The request middleware authenticates the session, verifies that the selected tenant exists and is active, checks the user's active membership, and then establishes an AsyncLocalStorage tenant context for the entire handler.

Scoped paths currently include workspace, documents, roles, users, settings, audit, backups, and AI APIs. Auth, Platform Admin, and health routes bypass tenant selection.

## Strict mode
Set `RECRUITOS_REQUIRE_TENANT_CONTEXT=true` to reject requests to scoped APIs when the tenant header is absent. Without this flag, legacy requests without the header continue to use the configured legacy tenant for compatibility.

## Important limitations
This middleware is an integration milestone, not production-ready tenant isolation. Existing API startup still loads legacy users, sessions, roles, and other process-level state into global variables. Some operations therefore are not tenant-scoped at the in-memory lifecycle level, and tenant-specific account provisioning/login flows have not been implemented. Do not enable strict mode or onboard real tenants until those remaining global state and authentication lifecycle components are refactored and verified with end-to-end tests.

## Tests
Unit tests cover tenant route classification, membership authorization, unauthorized tenant selection, missing tenant context in strict mode, bypass routes, and concurrent AsyncLocalStorage isolation.
