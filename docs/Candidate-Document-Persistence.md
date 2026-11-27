# Candidate Document Registry Persistence

Status: implementation committed on `codex/core-candidate-document-ledger`, stacked on the candidate profile registry branch. This is a tenant-scoped relational metadata projection; it is not a production rollout or a replacement for the private encrypted object store.

## Scope

Candidate CV documents are registered separately from the general document compatibility store. File bytes remain in the existing private encrypted storage adapter. PostgreSQL stores only tenant/candidate linkage, opaque storage key, SHA-256 checksum, MIME type, byte size, retention snapshot, uploader attribution and audit events.

## Tables

- `candidate_documents`: tenant + immutable document ID, candidate record ID, title/file name, opaque private storage key, plaintext SHA-256 checksum, MIME type, byte size, retention date/review metadata, uploader/time, explicit upload-attribution verification, review flag and deletion tombstone.
- `candidate_document_events`: append-only legacy registration, upload, metadata update, retention review/reopen and deletion history with field names only, actor and UTC time.

The candidate foreign key is composite `(tenant_id, candidate_record_id)` to `candidates`. Private file keys are opaque UUIDs; object paths and storage credentials are never exposed to the browser or stored in this table.

## Request lifecycle

1. The existing document API authenticates the user and applies the Candidates module permission.
2. Candidate CV links are normalized to exactly one candidate record ID. Ambiguous legacy name-only links fail closed.
3. New file bytes are encrypted by the existing private storage adapter. The adapter returns only a private file key, byte size, MIME type and plaintext SHA-256 checksum.
4. The shared candidate-document projection validates immutable candidate/file identity, bounded metadata and retention snapshots.
5. The Worker tenant store or cloud-enabled Node adapter calls `recruitos_record_candidate_documents`.
6. The RPC locks the tenant, compare-and-swaps the complete document compatibility snapshot, upserts active candidate document metadata, writes deletion tombstones, appends immutable document events and workspace audit events in one PostgreSQL transaction.
7. A stale document snapshot returns 409. A missing RPC/migration returns 503; candidate CV changes never fall back to a non-atomic cloud JSON write.
8. Removed encrypted objects are deleted only after the database tombstone commits. If object deletion fails, the document remains inaccessible in the compatibility store and the tombstone retains its opaque key for later cleanup.

Non-candidate documents continue using the existing document compatibility path. Local Node JSON mode remains a development path and does not claim relational transaction guarantees.

## Security and retention rules

- Candidate CVs must resolve to one candidate in the same tenant.
- Candidate/document IDs and candidate ownership are immutable.
- A registered CV cannot be reassigned or have its private file replaced under the same document ID; upload a new document ID for a replacement.
- File bytes, storage paths and credentials never enter the event ledger.
- SHA-256 is computed over plaintext bytes before encryption; legacy rows without a checksum are marked `needs_review`, not assigned a fabricated hash. Legacy rows first registered after upload are attributed to `legacy-import`, carry `upload_attribution_verified = false`, and remain flagged for review rather than falsely attributing the original upload to the user performing the backfill.
- Retention review metadata is server-stamped and owner-controlled by the existing route.
- Deletion is a soft-delete tombstone in the relational registry; document events are append-only.
- Direct table access is revoked. The atomic RPC is service-role only.
- The compatibility document store remains the current read model; relational document read APIs and UI read-side cutover are still pending.

## Legacy rollout

1. Apply the candidate pipeline and candidate profile registry migrations in dependency order in a disposable non-production database.
2. Run `supabase/verification/candidate_document_preflight.sql`.
3. Resolve missing/ambiguous candidate IDs, duplicate document IDs/storage keys, malformed file metadata and invalid retention snapshots.
4. Apply `20261127070000_recruitos_candidate_documents.sql`.
5. Run `candidate_document_postflight.sql`.
6. Verify rollback, concurrent document writes, idempotent RPC replay, storage cleanup failure and owner/recruiter access.
7. Reconcile historical document rows and only then plan a relational read-side cutover.

## Explicit gaps

- The migration is committed but not applied to any database.
- No automatic retry worker exists for private object cleanup after a committed tombstone; the opaque key remains available for a later cleanup job.
- The candidate document table is a write-side projection; GET still hydrates from the compatibility document store.
- Existing local Node JSON mode does not provide the Worker/PostgreSQL transaction.
- Full repository tests, Vite build, oxlint, PostgreSQL runtime/rollback tests and signed-in multi-role E2E remain release gates.

No production database, customer data, deployment or CI workflow is touched by this implementation.
