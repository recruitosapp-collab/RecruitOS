# RecruitOS Worker Session Membership Guard

## Current RecruitOS schema

This implementation targets the schema already present on `main`. Before enabling the guard, the migration backfills missing membership rows from each tenant's existing `users` store, while preserving any membership rows already present:

- `agencies(id)` is the tenant registry for the current pilot.
- `workspace_memberships(tenant_id, user_id, status)` is the membership authority. Existing UUID-backed users are backfilled as active or suspended from their current user record; existing membership rows are not overwritten. Durable sessions for any non-active membership are removed during the migration.
- `recruitos_sessions(tenant_id, token_hash, user_id, expires_at)` stores only SHA-256 token digests.

It deliberately does not use the divergent feature branch's `platform_tenants`, `platform_tenant_memberships`, or `platform_tenant_sessions` tables. Those require a separate full schema reconciliation before they can become the shared application model.

## Session creation

Migration `20261127100000_recruitos_worker_session_membership_guard.sql` introduces `recruitos_create_worker_session`.

The migration also pins the existing SECURITY DEFINER owner-bootstrap and user-replacement RPC search paths to `pg_catalog, public, pg_temp`. The new session RPC validates the tenant, user, lowercase SHA-256 digest and finite future expiry. It locks the agency row first, then the active membership row, and only then inserts the durable session. A digest conflict can refresh the same user's session but cannot rebind the digest to another user. The RPC uses a pinned SECURITY DEFINER search path and is executable only by `service_role`.

The Worker session repository now calls this RPC rather than inserting directly into `recruitos_sessions`. A failed membership check therefore fails closed before the browser receives a session cookie.

## Membership suspension and session revocation

The migration adds an AFTER UPDATE trigger on `workspace_memberships.status`. When a membership transitions from active to any non-active state, the trigger deletes sessions for exactly the same tenant and UUID user in the same database transaction. The existing atomic user replacement RPC already updates memberships while holding the agency lock, so session creation and membership suspension use the same tenant-first lock order.

This preserves sessions belonging to the same user in other tenants. Reactivation does not recreate revoked sessions; the user must sign in again.

## Validation and release boundary

- Static regression coverage checks the RPC lock order, membership predicate, digest/expiry validation, fixed search path, grants and tenant-scoped trigger deletion.
- Worker unit tests check that session creation calls the guarded RPC and fails closed on a 403 response.
- No migration has been applied.
- No PostgreSQL runtime/concurrency test has been executed in this turn.
- Apply only in a disposable non-production PostgreSQL/Supabase environment after confirming the migration history. Never apply directly to the connected shared/production project.

Required runtime cases: active member session creation; suspended/missing membership rejection; concurrent membership suspension versus session creation; digest rebinding rejection; and same user present in two tenants where suspension in tenant A leaves tenant B sessions intact.
