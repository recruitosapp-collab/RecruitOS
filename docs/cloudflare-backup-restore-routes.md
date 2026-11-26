# Cloudflare Worker backup and restore routes

The Worker-native backup endpoints are deliberately gated and remain disabled by default.

## Endpoints

- `GET /api/backup` — owner-only JSON backup export.
- `POST /api/backup/restore` — owner-only validated restore using the existing `recruitos-backup-v1` format.

The backup includes workspace records, role definitions, settings, audit history, the AI credit ledger, and private document contents. The user directory is metadata-only: password hashes, salts, and session tokens are never exported or restored. Restoring a backup never replaces current user credentials or membership records.

Private files are re-encrypted into the tenant-scoped Supabase Storage namespace. Restore validates the complete payload before writing workspace stores, stages new files first, rolls back stores on failure, and only then attempts cleanup of superseded private files. AI ledger import is idempotent by tenant and idempotency key.

## Required Worker configuration

Set `RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED=true` only after the Worker auth/session cutover is complete and validated. The route also requires:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `RECRUITOS_TENANT_ID`
- `RECRUITOS_DOCUMENT_ENCRYPTION_KEY`
- `RECRUITOS_PRIVATE_DOCUMENTS_BUCKET` (optional; defaults to `recruitos-private-documents`)

Do not enable this flag while requests can still authenticate through the legacy Render session store. If the flag is `false`, the Worker does not invoke the backup handler and returns `501 CLOUDFLARE_ROUTE_NOT_IMPLEMENTED` for this API path; it does **not** continue to Render. This Worker revision has no legacy API proxy. Roll back a deployed cutover by restoring a previously validated Cloudflare Worker version (or the prior edge routing configuration), not by toggling this route flag.

## Validation and safety

The routes enforce same-origin requests, durable Worker sessions, active-user checks, and owner-only access. The feature flag is not enabled in production by this change. Do not remove Render until auth/session compatibility, backup/restore parity, and production rollback have passed end-to-end validation.
