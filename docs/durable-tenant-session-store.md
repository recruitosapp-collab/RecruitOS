# Durable tenant session-store design

Status: **API wired to durable tenant session RPCs; migrations remain draft and unapplied**

## Why this is needed
The current API stores tenant session maps in the `workspace_stores` JSON payload. Per-instance queues serialize writes only within one process. Two API instances can concurrently write snapshots and overwrite one another. Session revocation is also not immediately visible to another instance with a stale in-memory cache.

## Proposed durable representation
Migration `20261121220000_recruitos_tenant_sessions.sql` adds a dedicated row per session:
- Composite key: `(tenant_id, token_digest)`
- Only SHA-256 token digests are persisted; never raw cookie tokens.
- User ID and expiry are stored, with tenant and expiry indexes.
- RLS enabled, direct grants restricted to service_role.
- RPCs provide upsert, revoke-one, and revoke-all-for-user operations.

## Database-side creation guard

Follow-up migration `20261126200000_recruitos_tenant_session_membership_guard.sql` replaces the session-upsert RPC with additional database-boundary checks:

- The tenant must exist and remain `active`; the tenant row is locked for the transaction.
- The app user must have an `active` row in `platform_tenant_memberships` for that exact tenant; that membership row is also locked while the session is inserted.
- Expiry must be in the future and no more than eight hours plus one minute of clock-skew tolerance, matching the API's eight-hour cookie/session lifetime.
- Replaying the same digest for the same user is idempotent. A digest already bound to a different user cannot be rebound.
- The `SECURITY DEFINER` function pins `search_path` to `pg_catalog, public, pg_temp`: trusted built-ins resolve first and the temporary schema is last, preventing temp-object shadowing of unqualified names.
- EXECUTE remains restricted to `service_role`; PUBLIC, `anon`, and `authenticated` are explicitly revoked.

The one-minute tolerance exists only for small API/database clock differences. It is not a configurable extension to the application session lifetime. This guard does not replace request-scoped tenant derivation or per-request membership authorization.

Run `supabase/verification/tenant_session_rpc_guard.sql` after the migration in an isolated non-production project. It is read-only and reports the function definition/security properties and effective EXECUTE grants. Static source assertions are in `server/migrationSql.test.js`.

## Required API follow-up before production
1. Keep the session repository bound to the current request tenant; never accept tenant ID from the cookie or an untrusted session payload.
2. Keep session validation querying durable storage (or use a bounded cache with explicit invalidation); stale cache must not permit a revoked session.
3. Use atomic durable operations for create/revoke and revoke-user; avoid replacing full JSON session snapshots.
4. Handle expired records with safe cleanup and bounded queries.
5. Preserve tests for simultaneous logins on two API instances, logout visibility across instances, revoke-all, tenant isolation, expiry, DB errors, and fail-closed behavior.
6. Apply and validate only in a non-production Supabase environment before any production rollout.

## Security notes
- The tenant ID is always derived from the authenticated request context, not from an untrusted RPC caller's cookie/header alone.
- Session digests are opaque, tenant-bound, and must not be logged.
- The migrations are ordered after the registry reconciliation migration and are intentionally not applied.
- The database-side guard is code-reviewed and has static regression assertions, but SQL execution, row-lock behavior, concurrency and revocation must still be validated on isolated PostgreSQL/Supabase staging.
