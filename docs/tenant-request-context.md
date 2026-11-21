# Tenant request context integration (foundation)

## Request selection
Tenant-scoped API paths accept the `x-recruitos-tenant-id` request header. The browser login flow asks for a workspace slug and resolves it through `GET /api/tenant/resolve?slug=...`; the selected tenant UUID is stored in browser local storage and the API fetch wrapper adds it to API requests. Invitation acceptance sets the tenant context from the acceptance response before redirecting to the workspace. The middleware loads tenant-specific authentication state first, then authenticates the request within that tenant context, validates that the selected tenant exists and is active, checks the user's active membership, and only then invokes the API handler.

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

## Authentication lifecycle implemented in this branch

- Tenant login UI resolves an active workspace slug and persists the selected tenant ID; the global browser API fetch wrapper attaches the tenant header. Invitation acceptance sets the tenant ID before redirecting.
- Tenant login requires `x-recruitos-tenant-id`, loads tenant-local auth stores, verifies credentials, and then checks active tenant and membership before creating a tenant-local session.
- Tenant session validation re-loads the selected tenant's auth state and checks membership/status. Tenant logout only deletes the session digest from the selected tenant's session store.
- Platform Admin login/session/logout remain in the legacy global auth store when no tenant header is supplied; non-platform-admin credentials are rejected in that mode.
- Public setup cannot bootstrap a tenant when a tenant header is supplied. Tenant owner provisioning is restricted to Platform Admins via `POST /api/platform/tenants/:tenantId/provision-owner`. This creates the tenant-local owner after reserving the tenant (`pending` → `provisioning`) through an RPC, then uses `recruitos_provision_tenant_owner` to atomically create active membership and activate it (`provisioning` → `active`). If finalization fails, the API attempts to remove the tenant-local owner record and cancel the reservation (`provisioning` → `pending`). A Platform Admin recovery endpoint can cancel a stuck reservation only when the tenant-local user store is empty; otherwise it refuses and requires manual review.
- Tenant auth routes fail closed when cloud persistence is unavailable. Tenant lifecycle audit events are written to the existing `platform_admin_audit_events` table using its `entity_type`, `entity_id`, and `target_tenant_id` fields (not the missing `platform_audit_events` table).

## Remaining limitations

- Provisioning uses a durable tenant status reservation to prevent parallel owner-provision attempts. Membership + tenant activation are atomic in Supabase through a row-locked RPC. The tenant-local user-store write is outside that DB transaction and is compensated on failure; stuck `provisioning` recovery, idempotency, and cross-instance failure handling still need a tested recovery workflow before production.
- Session, audit, workspace, and document persistence queues are tenant-keyed. Tenant auth state refreshes from durable storage when the tenant has no in-flight request; concurrent first requests now await one shared initialization promise, and overlapping same-tenant requests share state without being serialized. Cross-instance cache invalidation and concurrent durable session-store writes remain launch blockers. Platform audit table compatibility was aligned to the currently deployed `platform_admin_audit_events` schema and covered by the HTTP provisioning test.
- Tenant invitations, acceptance, team invitation UI, and Platform Admin owner-invitation UI are implemented in draft; final lifecycle validation, tenant deletion, and owner recovery remain.
- Platform Admin global identity/session model remains legacy and requires a dedicated review.
- Local-file compatibility and legacy configured-tenant fallbacks remain; multi-tenant production must use cloud persistence and eliminate unsafe global fallbacks.
- Real HTTP tests launch the production API server: one uses isolated local persistence to exercise Platform Admin setup/login/session/logout; another uses a mock Supabase REST/RPC service to exercise tenant login/session/logout, cross-tenant cookie replay rejection, hashed session persistence, owner provisioning, rollback on finalization failure, and successful retry. Mock RPC behavior does not validate PostgreSQL row locking or transaction atomicity against a real Supabase environment. Additional middleware HTTP tests cover cross-tenant cookie replay in both directions, suspended tenants, inactive memberships, and missing tenant context. Shared session lifecycle tests cover persistence rollback, expiry, inactive-user rejection, and targeted revocation.
- **Live Supabase schema mismatch (launch blocker, verified 2026-11-21):** the connected RecruitOS project currently has `agencies`, `workspace_memberships`, and `platform_admin_audit_events`, but does not have the API's required `platform_tenants`, `platform_tenant_memberships`, `platform_plans`, or `platform_audit_events`. The tenant registry/membership and audit schema must be reconciled and migrated in a reviewed non-production environment before this branch can work against the live database. No migration was applied during this check. Read-only checks also confirmed one existing agency, two workspace-store rows, zero workspace memberships, and one active platform-admin allowlist record; the configured legacy tenant UUID matches the existing agency. The migration plan must preserve this mapping and the current store data. Existing tables are RLS-enabled with no policies and have service-role-only grants (the advisor reports this as informational).
- Strict tenant context enforcement and production migration validation still need to be completed before customer onboarding.

Do not merge or deploy this branch as complete tenant isolation or onboard real customers until transactional provisioning, full API lifecycle tests, and remaining persistence/security work are verified.

## Tests
Unit tests cover tenant route classification, membership authorization, unauthorized tenant selection, missing tenant context in strict mode, bypass routes, concurrent AsyncLocalStorage isolation, selected-tenant authentication-state lookup, concurrent first-request auth-state initialization, durable state refresh, nested context reuse, and tenant-keyed queue serialization/recovery. HTTP end-to-end tests use a real local server to verify tenant session access, cross-tenant cookie replay rejection, suspended/inactive access rejection, and missing-header rejection. Session lifecycle tests cover the production-shared primitives, including creation rollback, expiration, inactive-user rejection, and targeted logout revocation. The tenant HTTP test validates cloud-backed auth and provisioning against a mock REST/RPC service, but does not validate PostgreSQL row locking, actual transaction atomicity, or recovery against a real Supabase database.
