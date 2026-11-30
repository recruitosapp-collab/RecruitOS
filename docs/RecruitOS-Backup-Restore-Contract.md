# RecruitOS Worker Backup Restore Contract

## Scope and compatibility

The native Worker endpoint is POST /api/backup/restore. It accepts only signed, tenant-bound RecruitOS backup v2 envelopes. Legacy Node v1 backups are rejected by this endpoint because they have no tenant-bound HMAC metadata. While the Worker backup flag remains disabled, the existing Production Node fallback remains the compatibility path for legacy v1 backups.

The signed v2 payload must match the configured tenant UUID and the current active owner identity. A backup exported for one tenant cannot be restored into another tenant.

## Restore sequence

1. Require a same-origin POST and an active durable session for the current workspace owner.
2. Read a bounded JSON body and validate the v2 schema, workspace collections, document types, roles, settings, owner identity and AI-credit ledger.
3. Verify HMAC-SHA-256 before uploading or changing anything.
4. Read current workspace, document, role and settings snapshots.
5. Preserve current billing settings. Historical backup data cannot resurrect a paid plan, pending order or old payment state. User accounts and sessions are never replaced.
6. Re-encrypt each private attachment with a new tenant-scoped object UUID before the database transaction.
7. Call one service-role-only RPC. The RPC rechecks active owner membership and owner user state, locks the tenant and snapshots, compares expected values to prevent lost updates, merges AI-credit history idempotently, replaces workspace stores and appends a restore audit event in one transaction.
8. If the RPC reports a compare-and-swap conflict, delete newly uploaded objects. If its response is ambiguous, retain those objects because the database may have committed references to them.
9. After a confirmed commit, remove obsolete old private objects. Cleanup failures are reported as cleanupPending and do not reverse a committed restore.

The restore intentionally does not overwrite users, sessions, membership records or audit history. Existing audit history is preserved and a new restore event is appended. AI-credit history is append-only: an existing idempotency key must match the imported row exactly or the whole transaction fails.

## Safety gate

The Worker route remains behind RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED. The SQL migration is source-only and has not been applied. Do not enable the route until the function has been replayed and rolled back in disposable PostgreSQL, concurrent owner revocation and compare-and-swap conflicts have been tested, encrypted object compensation has passed, and isolated Preview tenant backup/restore/rollback E2E succeeds.

No production migration, RLS change, production database write or Preview-to-production data copy is part of this implementation.
