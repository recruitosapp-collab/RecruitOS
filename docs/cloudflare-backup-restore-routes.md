# Cloudflare Worker backup and restore routes

The Worker-native backup endpoints are deliberately gated and remain disabled by default.

## Endpoints

- `GET /api/backup` — owner-only JSON backup export.
- `POST /api/backup/restore` — owner-only restore of a signed `recruitos-backup-v2` envelope.

The backup includes workspace records, role definitions, settings, audit history, the AI credit ledger, private document contents, and a tenant binding. The user directory is metadata-only: password hashes, salts, and session tokens are never exported or restored. Restoring a backup never replaces current user credentials or membership records. AI ledger export uses one tenant-scoped `recruitos_export_ai_credit_ledger` RPC. The RPC takes the same per-tenant advisory transaction lock used by ledger writers, then returns the exact count and deterministically ordered `(created_at,id)` rows in one bounded PostgreSQL transaction (maximum 10,000 entries). A `BEFORE INSERT` trigger takes that same lock for direct inserts too, so an insert cannot interleave with the snapshot. The Worker validates the returned count, tenant IDs, row shape, and unique IDs/idempotency keys before signing; an incomplete or inconsistent snapshot fails before the backup audit write.

Every v2 backup contains the normalized `tenantId` and an HMAC-SHA-256 integrity record. The signature covers the canonical JSON representation of the complete backup payload, including its tenant binding. Restore checks the current request-scoped tenant, rejects a tenant mismatch, and verifies the signature **before reading existing workspace stores, staging private files, or writing any data**. A modified payload, a different tenant, an unsupported signing-key version, or an unbound legacy v1 backup is rejected.

Private files are re-encrypted into the current request-tenant-scoped Supabase Storage namespace. After signature verification, restore validates the complete payload and stages files before changing workspace stores. Staging uses an all-settled barrier: every upload attempt finishes before compensation begins, preventing a sibling upload from completing after cleanup has already run. Successfully returned object keys are tracked for cleanup. A storage transport failure without a returned key is treated as an uncertain object outcome and requires manual recovery rather than being reported as a complete rollback. Workspace writes are tracked before each request so a network failure after a remote commit is included in compensation.

On restore failure, every attempted workspace-store compensation and every known staged-file deletion is awaited. A fully successful compensation returns HTTP 503 with `code=BACKUP_RESTORE_ROLLED_BACK`, `recoveryRequired=false`, and `failedCompensations=0`. If any store rollback, staged-file deletion, or unaddressable upload outcome is uncertain, the response is `BACKUP_RESTORE_ROLLBACK_INCOMPLETE`, `recoveryRequired=true`, and a numeric `failedCompensations` count; it never claims the previous state was preserved. Operators must stop retries, compare the pre-restore safety snapshot with the tenant stores, inspect the tenant-scoped Storage prefix, and perform a reviewed manual reconciliation in the disposable environment. No object path or secret is returned to the caller.

After a successful restore, deletion of superseded private objects remains best-effort. The response includes `cleanupPending`, the number of failed old-object deletions. A non-zero value means the restored workspace is active but old encrypted objects may remain orphaned; record and reconcile that cleanup in the staging runbook before considering the drill complete.

AI ledger restore uses the single-call `recruitos_import_ai_credit_ledger(p_tenant_id, p_entries)` RPC introduced by migration `20261126221000_recruitos_atomic_ai_credit_ledger_import.sql`. Before reading existing workspace stores or staging files, restore calls the RPC with an empty array to verify that the migration and service-role grant are available; if not, it returns `503 BACKUP_LEDGER_IMPORT_UNAVAILABLE` without restore mutations. The actual import attaches the explicit request-scoped tenant ID to every inserted row, takes the same per-tenant advisory lock as normal usage/adjustment writers, rejects duplicate keys inside the backup and rejects an existing idempotency key whose immutable event data differs. All ledger entries are inserted in one PostgreSQL transaction; exact existing entries are skipped idempotently. This makes the ledger import atomic, not the entire multi-store restore: workspace stores still use compensating rollback and private files are staged/cleaned separately. The migration has not been applied; validate it only in a disposable non-production Supabase project.

The snapshot export relies on the ledger's append-only contract and transaction lock. The export RPC holds the tenant advisory lock while it counts and aggregates rows; a separate `BEFORE INSERT` trigger obtains the same lock for every insert, including direct service-role inserts. Existing usage, adjustment and restore-import RPCs already use this lock. This gives the backup one internally consistent ledger snapshot rather than several offset reads. Follow-up migration `20261126223000_recruitos_ai_credit_ledger_append_only.sql` installs a `BEFORE UPDATE OR DELETE` rejection trigger, enables RLS, revokes all table privileges from browser roles and `service_role`, then grants `service_role` only `SELECT` and `INSERT`; `TRUNCATE` is not granted. The trigger is `SECURITY INVOKER` with `search_path = pg_catalog, pg_temp`. Migration `20261126233500_recruitos_ai_credit_ledger_snapshot_export.sql` adds the insert-serialization trigger and the service-role-only snapshot RPC, both using the same fixed-path, `SECURITY INVOKER` advisory-lock contract. The read-only postflight checks the new trigger and RPC grants, inspects the stored PostgreSQL function bodies to confirm the insert trigger, snapshot RPC and atomic-import RPC use the same tenant lock namespace, and verifies that the snapshot/import locks precede their count/insert statements. These controls protect ordinary runtime roles, not a database owner/superuser that can disable triggers or change grants. The migration is prepared but unapplied.

Run `supabase/verification/ai_credit_ledger_append_only_postflight.sql` on the disposable project after the ledger table, atomic-import, append-only and snapshot-export migrations. It is read-only and reports PASS/FAIL for table existence, RLS, the enabled row-level trigger, required `service_role` SELECT/INSERT, forbidden UPDATE/DELETE/TRUNCATE, and zero browser-role table access. Do not enable backup export unless every check passes.

## Required Worker configuration

Set `RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED=true` only after the Worker auth/session cutover is complete and validated. The route also requires:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- Request-scoped tenant UUID (or the configured default tenant)
- `RECRUITOS_DOCUMENT_ENCRYPTION_KEY`
- `RECRUITOS_BACKUP_SIGNING_KEY` — a separate, canonical base64-encoded 32-byte secret
- `RECRUITOS_PRIVATE_DOCUMENTS_BUCKET` (optional; defaults to `recruitos-private-documents`)

Store the signing key as a Cloudflare Worker secret in each environment. Never put it in `wrangler.jsonc`, source control, backup output, or logs. The route preflight validates the key's encoding and length without returning its value. Do not reuse the document-encryption key.

The signing key must remain stable for as long as backups signed with it need to be restorable. Changing it invalidates existing backup signatures; export and verify fresh backups before a planned key rotation. The current implementation supports key version 1 only.

Unbound `recruitos-backup-v1` files are intentionally not auto-restored by this Worker because their source tenant cannot be proven. Preserve such files offline; do not add a tenant ID manually and treat that as proof of provenance.

Do not enable this flag while requests can still authenticate through the legacy Render session store. If the flag is `false`, the Worker does not invoke the backup handler and returns `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED` for this API path; it does **not** continue to Render. Roll back a deployed cutover by restoring a previously validated Cloudflare Worker version (or the prior edge routing configuration), not by toggling this route flag.

## Manual disposable-tenant drill (required before enabling)

This procedure is prepared for an isolated staging project; it was not run as part of this code change.

1. Create a disposable Supabase project with two independent tenant UUIDs (A and B), separate owner users/memberships, and durable sessions. Do not use a shared or production project.
2. Configure a random 32-byte base64 signing secret with `wrangler secret put RECRUITOS_BACKUP_SIGNING_KEY` in the staging Worker environment. Configure the document-encryption key separately. Keep the backup route flag off until the route preflight reports no missing/invalid bindings.
3. Enable only the backup route in that disposable environment. Sign in as tenant A's owner and export a backup. Confirm `schemaVersion=recruitos-backup-v2`, normalized tenant A UUID, `integrity.algorithm=HMAC-SHA-256`, and `integrity.keyVersion=1`.
4. Submit the untouched tenant-A backup to tenant B's restore endpoint. Expect HTTP 403 `BACKUP_TENANT_MISMATCH`; verify no workspace-store rows changed and no Storage objects were uploaded or removed.
5. Change one value in the signed backup without re-signing it and submit it to tenant A. Expect HTTP 400 `BACKUP_INTEGRITY_INVALID`; verify no workspace-store or Storage mutations occurred.
6. Restore the untouched backup to tenant A. Expect success, then verify workspace records, roles, settings, audit history, documents and AI ledger. Confirm current users, password credentials, memberships and sessions were not replaced.
7. Repeat the same signed backup restore. The ledger RPC should report the existing exact idempotency keys as skipped and must not create duplicate entries. In a separate disposable fixture, pre-create one of those keys with different immutable event data; the import RPC must fail without inserting any other entry from that payload.
8. Export a fresh safety backup before the restore, restore it to rehearse rollback, and compare the restored data with the pre-drill snapshot.
9. In a disposable fixture with the import migration absent, submit a signed backup with an AI ledger. Expect HTTP 503 `BACKUP_LEDGER_IMPORT_UNAVAILABLE` before any workspace-store or Storage mutation. Then submit an unbound `recruitos-backup-v1` file and a malformed signing key; expect HTTP 400 `BACKUP_VERSION_UNSUPPORTED` and route-preflight HTTP 503 respectively.
10. In a separate two-session disposable PostgreSQL check, keep the snapshot RPC transaction open briefly in session A, attempt a direct ledger INSERT in session B, and verify that session B waits until session A commits. Then confirm the returned `total` equals the number of returned rows and that the next snapshot includes the committed insert. This verifies that the insert trigger and export RPC share the tenant lock.
11. Inject a private-file staging failure with at least two files. Verify the handler waits for all upload attempts, removes every known staged object, writes no workspace stores, and reports `BACKUP_RESTORE_ROLLBACK_INCOMPLETE` if any upload outcome has no returned object key.
12. Inject a workspace-store write failure and separately a compensation failure. Verify complete compensation returns `BACKUP_RESTORE_ROLLED_BACK`; incomplete compensation returns `BACKUP_RESTORE_ROLLBACK_INCOMPLETE`, `recoveryRequired=true`, and a non-zero `failedCompensations` count. Never interpret that response as a successful restore.
13. Inject deletion failure for a superseded private object after a successful restore. Verify the response remains successful but reports non-zero `cleanupPending`; record the orphan-cleanup task in the disposable environment.
14. Disable the backup route again after the drill. Keep the signing key stable; planned key rotation requires fresh verified exports because old signatures are not accepted by a new key.

## Validation and safety

The routes enforce same-origin requests, durable Worker sessions, active-user checks, and owner-only access. The backup signing secret is an additional integrity boundary, not a substitute for tenant authorization or Supabase RLS. The feature flag remains disabled in checked-in environments. Before enabling it, perform a signed-in restore/rollback drill on a disposable tenant and verify that a signed backup from tenant A is rejected by tenant B without file or database writes. Do not remove Render until auth/session compatibility, backup/restore parity, and production rollback have passed end-to-end validation.
