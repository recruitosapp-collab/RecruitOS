# Durable tenant session-store design

Status: **API wired to durable tenant session RPCs; migration remains draft and unapplied**

## Why this is needed
The current API stores tenant session maps in the `workspace_stores` JSON payload. Per-instance queues serialize writes only within one process. Two API instances can concurrently write snapshots and overwrite one another. Session revocation is also not immediately visible to another instance with a stale in-memory cache.

## Proposed durable representation
Migration `20261121220000_recruitos_tenant_sessions.sql` adds a dedicated row per session:
- Composite key: `(tenant_id, token_digest)`
- Only SHA-256 token digests are persisted; never raw cookie tokens.
- User ID and expiry are stored, with tenant and expiry indexes.
- RLS enabled, direct grants restricted to service_role.
- RPCs provide upsert, revoke-one, and revoke-all-for-user operations.

## Required API follow-up before production
1. Add a session repository abstraction that uses this table for cloud mode and preserves local-file mode for development/tests.
2. Make session validation query durable storage (or use a bounded cache with explicit invalidation strategy); stale cache must not permit a revoked session.
3. Use atomic durable operations for create/revoke and revoke-user; avoid replacing full JSON session snapshots.
4. Handle expired records with safe cleanup and bounded queries.
5. Add tests for simultaneous logins on two API instances, logout visibility across instances, revoke-all, tenant isolation, expiry, DB errors, and fail-closed behavior.
6. Apply and validate only in a non-production Supabase environment before any production rollout.

## Security notes
- The tenant ID is always derived from the authenticated request context, not from an untrusted RPC caller's cookie/header alone.
- Session digests are opaque, tenant-bound, and must not be logged.
- The migration is ordered after the registry reconciliation migration and is intentionally not applied.

## Database-side active-membership guard (draft)

Migration `20261121266000_recruitos_tenant_session_membership_guard.sql` replaces the three durable-session RPC bodies after the base session migration:

- Session creation requires an active tenant and an active membership for the same `(tenant_id, app_user_id)`.
- The tenant row is locked first, then the membership row, both with `FOR SHARE`, before inserting the session. This follows the tenant-then-membership lock order used by membership synchronization and prevents a status change from racing through the insert transaction.
- Expiry must be finite and in the future; the token digest must be a lowercase 64-character SHA-256 hex value.
- A digest conflict can refresh the same user's session but cannot rebind the digest to another user.
- All three SECURITY DEFINER RPCs use `search_path = pg_catalog, pg_temp` and fully qualified table names. Execute remains restricted to `service_role`.
- Revoke operations intentionally do not require active membership, so cleanup still works after a tenant/member is disabled.

`supabase/verification/tenant_session_rpc_postflight.sql` checks the function definitions, fixed search path, active tenant/membership guards, tenant-scoped revocation predicates and role execution privileges using PostgreSQL catalogs only.

The migration is a review artifact and has **not** been applied. Run it only after the full registry/session chain has been reviewed and applied to a disposable non-production Supabase project. Validate concurrent membership disable versus session creation, cross-tenant digest replay, expired-session rejection and revoke-one/revoke-user behavior before production consideration. The application must continue checking active membership on every authenticated request; this RPC guard is defense in depth, not a replacement for request authorization.
