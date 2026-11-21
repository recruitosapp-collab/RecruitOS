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
