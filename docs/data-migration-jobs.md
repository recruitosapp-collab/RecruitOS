# RecruitOS Integrations & Data Migration Jobs

Status: implementation draft on a review branch. Worker routes and SQL migration are not enabled in a deployed environment. The SQL migration has not been applied to the shared Supabase project.

## Scope

The initial adapters are vendor-neutral starter templates only:

- Generic / custom field mapping.
- Generic ATS.
- Generic HRMS (employee/contact directory mapped into RecruitOS recruiter records).
- Generic CRM (company/account records mapped into RecruitOS clients and vendors).

These adapters map common header names; they are not verified connectors to any named vendor. Operators must confirm source-field meaning, external IDs and relationship semantics before preview/commit. No vendor-specific connector may be claimed without authoritative mappings.

Supported workspace collections:

- Clients, requirements, candidates, submissions and interviews. Candidate-embedded legacy submissions are normalized to a standalone collection with stable `candidateId` links in versioned archives. Repeated submission IDs are collapsed only when their populated fields agree; conflicting representations fail closed instead of silently choosing one. Client `ownerId` is preserved only as a recruiter-record relationship; requirement `recruiterId`, `assignedRecruiterId` and `accountManagerId` are likewise validated against recruiter records.
- Agreements, placements, invoices, collections, recruiters and vendors.
- Optional document metadata.
- Optional private document attachments in signed RecruitOS JSON archives only.

The portable contract deliberately excludes user accounts, password hashes, sessions, authentication tokens, API keys, service keys, access keys, signing/encryption keys, provider credentials, tenant/user/actor IDs, owner permissions, role definitions, memberships, workspace settings, audit history and AI credit/subscription/payment balances. The client `ownerId` exception is strictly a business foreign key to a recruiter record; user and platform-owner identities remain excluded. AI credits and payments are not transferable business records.

## Formats

### Versioned JSON archive

- `archiveType: recruitos-data-archive`
- `schemaVersion: 1.0.0`
- `source`: system and environment (`preview` or `production`); tenant/user/actor IDs are never exported
- `records`: supported collection arrays with stable IDs, external references and relationship IDs preserved
- `documents`: optional metadata and, only with explicit authorization, attachment data URLs
- `integrity`: HMAC signature over the complete archive manifest and records

RecruitOS-origin archives must have a valid signature and a recognized source environment; provenance rejects extra fields so tenant/user/actor identifiers cannot be exported. Cross-environment imports are rejected in both directions: Preview-origin archives cannot enter Production, and Production-origin archives cannot enter Preview. Same-environment tenant migration is owner-authorized and still writes only to the currently authenticated target tenant.

### CSV and XLSX

CSV and XLSX jobs operate on one selected non-document entity per job. Document metadata and private attachments are available only in signed JSON archives with explicit `includeDocuments` authorization. Exports include a signed provenance row/manifest and a `record_json` cell so stable IDs, relationship IDs and nested fields survive round trips. CSV formula-leading cells are escaped.

CSV imports use strict field quoting: quotes may only begin at the start of a field, and after a closing quote only a comma or record terminator is accepted. Rows with more values than the header row are rejected rather than silently truncating source columns; omitted trailing values are padded as empty strings. Blank records are skipped without collapsing physical source line numbers; validation errors retain the original line even after blank rows and embedded quoted newlines. CSV parsing enforces the same 256-column, 100,000-data-row and 500,000-cell limits as XLSX, incrementally before oversized rows are retained. CSV and XLSX exports enforce those same tabular limits so the generated file remains re-importable by the corresponding parser.

The XLSX adapter writes a single Records worksheet and imports the first worksheet. It validates that each cell's worksheet row reference matches its containing row, rejects duplicate or out-of-order row and cell indexes, and preserves sparse worksheet row numbers in validation error locations, including cross-entity relationship errors; omitted row and cell indexes are inferred sequentially. It reads rows only from one `sheetData` element and rejects rows outside that element. XML comments, CDATA, DTD/entity declarations, processing instructions other than an initial XML declaration, unknown entity references and invalid XML 1.0 characters are rejected before tabular extraction; row/cell attributes may use either XML quote style. Shared-string cells require a canonical in-range index, and boolean cells accept only OOXML values 0 or 1; malformed values are rejected instead of silently becoming an empty string or false. It supports ordinary OOXML workbooks with stored or DEFLATE ZIP entries where the Worker runtime exposes `DecompressionStream('deflate-raw')`. DEFLATE output is streamed and stopped at the ZIP entry's declared uncompressed size and the 25 MB per-entry ceiling; the parser also caps worksheets at 256 columns, 100,000 rows and 500,000 cells, and uses sparse row maps rather than allocating through attacker-controlled column indexes. Inconsistent ZIP headers, ZIP expansion beyond declared sizes and unsupported compression are rejected. It does not evaluate formulas, macros, external links or embedded objects.

### Generic field mapping and stable IDs

Mapping is a JSON object from source header to RecruitOS field, for example:

    {
      "Candidate ID": "externalId",
      "Candidate Name": "name",
      "Email Address": "email",
      "Client ID": "clientId"
    }

The Generic ATS/HRMS/CRM templates supply common aliases; a custom mapping overrides those defaults. Matching field names are accepted without an explicit mapping. A custom mapping may target `ownerId` for the root-level client-to-recruiter business relationship; the same field remains protected on other entities and nested objects by per-record validation. Nested record data may be supplied in `record_json`. Unknown entity collections and protected fields are rejected.

When an external row has no RecruitOS `id` but supplies a mapped `externalId`, that external ID becomes its stable local ID and is also stored under `externalRefs[sourceSystem]`. Stable IDs must be printable strings or numbers up to 128 characters; control characters are rejected so identifiers survive CSV/XLSX and cross-system transfers predictably. This lets related rows resolve against the same imported source IDs. Relationship IDs must resolve either inside the import or in the destination tenant's existing workspace. If the source system does not provide stable IDs, import related collections together or resolve references before commit.

## Worker API

All routes are under `/api/integrations/data-migration` and require an active workspace owner session, same-origin mutation requests, the current Worker tenant, Supabase server binding, a tenant-derived document encryption key and a separate archive signing key. Production uses `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` plus `RECRUITOS_BACKUP_SIGNING_KEY`; Preview uses `RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY` plus `RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY`. Each pair must be canonical base64 32-byte keys, and the encryption/signing keys must differ. Preview credentials must not collide with production credentials. The route flag is default-off:

`RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED`

- `GET /api/integrations/data-migration/jobs?limit=20` — list recent tenant jobs.
- `POST /api/integrations/data-migration/jobs` — create an import or export job; header and body idempotency keys must match when both are supplied.
- `GET /api/integrations/data-migration/jobs/:id` — read status and contiguous upload/download progress.
- `GET /api/integrations/data-migration/jobs/:id/events` — read tenant-scoped append-only audit events for the job.
- `GET /api/integrations/data-migration/jobs/:id/errors?after=-1&limit=1` — read encrypted row-level validation errors in ordered, resumable pages; `after` is the last error-chunk index returned.
- `POST /api/integrations/data-migration/jobs/:id/chunks` — append one 256 KiB source chunk with SHA-256; upload is resumable and chunk indexes must be contiguous.
- `POST /api/integrations/data-migration/jobs/:id/preview` — parse, map, validate and duplicate-check without mutating workspace data.
- `POST /api/integrations/data-migration/jobs/:id/commit` — commit a previewed import with `{ "confirm": true }`.
- `GET /api/integrations/data-migration/jobs/:id/download?after=-1` — retrieve resumable export artifact chunks.
- `POST /api/integrations/data-migration/jobs/:id/cancel` — cancel a non-terminal job.

Current limits: 50 MB source/artifact, 256 KiB source/artifact chunks, 200 source/artifact chunks, 100,000 tabular rows, at most 100 records and 220 KB canonical JSON per preview chunk, at most 500 errors and 220 KB canonical JSON per error chunk, at most 200 encrypted error pages, and seven-day job expiry. The job row retains only the first 20 validation errors as a sample; the complete row-level report is fetched through the paginated error endpoint and can be downloaded as CSV.

## Import semantics

1. Create an idempotent tenant job.
2. Upload ordered source chunks. Replaying an identical plaintext checksum is safe even though AES-GCM uses a fresh random nonce; a different checksum at an existing index is rejected.
3. Preview parses the source, applies generic/custom field mapping, rejects credential-like/protected fields, validates relationship references and detects duplicates by stable ID and entity-specific natural keys. Candidate identity checks normalized email and phone independently; a populated email never masks a phone collision. Duplicate samples and relationship errors retain original CSV physical lines and XLSX worksheet rows rather than renumbering after parsing.
4. Existing duplicates are skipped; they are never overwritten. Validation errors block commit. The job row retains only a 20-row sample; the complete report is stored in tenant-derived AES-256-GCM encrypted error chunks and retrieved through the paginated error endpoint.
5. Preview chunks are encrypted before persistence. Preview is non-mutating.
6. Preview records the workspace and document-store `updated_at` versions. Commit re-reads both stores and rejects a stale preview with `409 DATA_MIGRATION_PREVIEW_STALE` before staging private attachments if either changed. It then uses a second optimistic `updated_at` check inside the atomic import RPC to catch edits racing between the commit snapshot and transaction. Workspace, document metadata and audit store writes occur in one database RPC transaction.
7. Successful commit is idempotent. The job and workspace audit event record the actor and imported collection counts.
8. Private attachments are staged before the atomic Postgres apply. If the apply response is lost or ambiguous, the Worker calls `recruitos_reconcile_data_migration_import`. That read-only RPC takes the same tenant advisory transaction lock and job-row lock as `recruitos_apply_data_migration_import`, so it waits for any in-flight transaction to commit or roll back before returning the job state. A completed job is returned as success and its referenced files are preserved. Only a settled non-completed import state (`previewed`, `failed`, `cancelled` or `expired`) permits staged-file cleanup. If the reconciliation RPC is unavailable, returns an unsettled/unknown state, or the job cannot be confirmed, staged files are retained and the API returns `503 DATA_MIGRATION_COMMIT_OUTCOME_UNKNOWN`; an ordinary job SELECT is never treated as proof of rollback. Retry the same job or use the serialized reconciliation path before any manual cleanup.

The first version is merge-only. It does not provide replace/delete semantics or destructive overwrite modes.

## Documents and attachments

Document metadata is excluded unless `includeDocuments` is explicitly true. Attachment transfer is available only for signed RecruitOS JSON archives and requires all of:

- `includeDocuments: true`
- `includeAttachments: true`
- `confirmSensitiveData: true`

Only the root-level `documents[].attachmentDataUrl` field is accepted as an attachment payload. Nested attachment payloads are rejected even when all three options are enabled, so binary data cannot be retained as ordinary document metadata.

Export reads the source file only through the current tenant's private document repository. Attachment bytes travel inside the signed archive and are stored in migration job chunks encrypted at rest. The exported document metadata marks an included attachment as available; importing the authorized data URL re-encrypts it in the destination tenant and restores `attachmentAvailable: true` without carrying the source storage key. Import writes a new encrypted object under the destination tenant's storage derivation and replaces the source key. Source storage paths/keys are never exported. If attachment transfer is not authorized or no attachment bytes are present, imported metadata is marked as needing a re-upload; a source tenant storage key is never reused.

## Persistence, encryption and retention

The migration creates:

- `data_migration_jobs`
- `data_migration_job_chunks`
- `data_migration_job_events`

All three tables use RLS + FORCE RLS; direct table access is revoked from browser roles and service_role. All reads/writes use tenant-parameterized SECURITY DEFINER RPCs with pinned search paths. Workspace/document/audit snapshots use `recruitos_read_data_migration_store_snapshot`; import commit uses `recruitos_apply_data_migration_import`.

Source, preview, validation-error and export-artifact chunks are AES-256-GCM encrypted in the Worker using a tenant-derived key (HKDF-SHA-256 from the document-encryption master key and tenant UUID) before JSONB persistence. The database stores the plaintext SHA-256 checksum for idempotency/integrity, a random 96-bit IV and ciphertext. Readback authenticates/decrypts and rechecks the plaintext checksum before parsing or downloading.

Physical payload cleanup is deliberately **not scheduled by this integration**. The expiry RPC remains available for a separately reviewed maintenance release, but this Worker does not register a Cron Trigger or invoke the purge. Job APIs enforce the seven-day `expires_at` boundary; encrypted source/preview/error/export payload cleanup must be enabled only after a dedicated retention schedule, production-only bindings review, disposable PostgreSQL verification and an operational owner are approved. Minimal job metadata and append-only audit events are retained. No Preview environment can invoke production cleanup.

## Verification and rollout gates

The migration and Worker code are source-only on a review branch. `wrangler.jsonc` defaults the Data Migration route flag to `false`; no retention Cron Trigger is registered. No migration has been applied to the shared Supabase project, no Preview data has been copied into production, no retention purge has been executed, and no production workspace has been mutated.

Before enabling `RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED`:

1. Run the data-migration Node route/repository/format/SQL tests, full repository tests, Vite build and oxlint.
2. Apply the SQL migration only to a disposable non-production Supabase branch.
3. Test concurrent workspace edits, chunk replay with fresh AES-GCM nonces, wrong-key/tampered ciphertext, import commit idempotency, retention purge and rollback.
4. Verify authenticated Cloudflare staging with isolated tenant data and private document storage.
5. Coordinate route registration and public API/webhook namespace ownership with Platform Foundation and the public API teammate.

Never import a signed archive across environments; Preview archives are accepted only by Preview Workers and Production archives only by Production Workers.


## Encrypted chunk context binding

Data-migration chunk envelopes use encryption version 2. The Worker derives a tenant-specific AES-256-GCM key with HKDF-SHA-256 and binds each ciphertext using AES-GCM additional authenticated data (AAD): tenant UUID, job UUID, chunk kind, chunk index, plaintext SHA-256 checksum, encoding, algorithm and envelope version. Copying a valid ciphertext to another tenant, job, chunk kind or index—or changing its checksum/encoding—fails authenticated decryption even when the same tenant key is available.

Migration `20261128110000_recruitos_data_migration_chunk_context_aad.sql` rejects any pre-v2 chunk before installing a database constraint that accepts only canonical version-2 AES-256-GCM envelopes. Because the earlier data-migration migration is source-only and no jobs/chunks have been created in the shared database, this is a fail-closed schema upgrade rather than a data rewrite. Do not apply either migration to the shared/production database; use a disposable PostgreSQL staging database for replay and rollback validation.

## Immutable source-file manifests and resumable upload integrity

Every new import job created by the Admin UI includes an immutable `options.sourceManifest` before the first chunk is uploaded:

- `totalBytes`: exact source file size (1–50,000,000 bytes).
- `chunkCount`: exact number of 256 KiB chunks.
- `chunkSha256s`: one lowercase SHA-256 digest per chunk, in order.
- `sha256`: SHA-256 digest of the complete source file.

The normalized manifest is included in the canonical job request hash and persisted with the job options. Reusing an idempotency key for a different file therefore returns a conflict instead of silently attaching new bytes to an existing job. The Admin UI retains the same idempotency key when job creation has an ambiguous network response, and rotates it only when the canonical request fingerprint changes. Each upload must be sequential, have the exact expected byte length, and match the manifest digest for that chunk. Retries of an already stored chunk remain idempotent only when the plaintext checksum is identical.

Preview verifies contiguous chunk indexes, the declared total size, every per-chunk digest and the complete-file digest before parsing. An incomplete or out-of-order upload returns `409 DATA_MIGRATION_SOURCE_UPLOAD_INCOMPLETE` without marking the job failed, so the owner can re-select the exact original file and resume from the first missing chunk. A changed file or substituted chunk is rejected; a whole-file digest mismatch fails the job before parsing. The manifest contains hashes and sizes only; it contains no business-record values, credentials, session data or tenant identifiers.

Legacy import jobs without a source manifest cannot accept additional chunks or be previewed by this version; create a new job through the current Admin UI to obtain the immutable manifest.

## Database-side source-manifest enforcement

Migration `20261128210000_recruitos_data_migration_source_manifest_guard.sql` adds a second enforcement boundary for resumable source uploads:

- New import jobs must persist exactly four canonical manifest fields: `totalBytes`, `chunkCount`, `chunkSha256s` and `sha256`.
- PostgreSQL validates integer byte/chunk counts, the 50 MB / 200-chunk ceilings, the 256 KiB chunk-count formula, digest-array length and lowercase SHA-256 syntax before accepting the job.
- The source-manifest digest list cannot be changed after job creation.
- Before any source chunk row is inserted, PostgreSQL checks that its tenant/job owns a manifest, the chunk index is within the declared count, and the supplied plaintext checksum equals the digest at that exact index.
- Export jobs cannot carry an import source manifest.
- The Worker still verifies actual plaintext byte lengths, per-chunk bytes and the complete-file SHA-256 before parsing; the database trigger binds persisted chunk metadata to the immutable job manifest but does not replace Worker-side byte verification.

The trigger is source-only and must be replayed after the base data-migration jobs migration in a disposable PostgreSQL database. It has not been applied to the shared or production database.

## Authorization invariant

Every Data Migration request requires both the existing authenticated owner session and a fresh database assertion through `recruitos_assert_integration_owner`. The assertion is tenant-pinned by the Worker repository and requires an active `workspace_memberships` row with `role_key = 'owner'` plus the matching active owner snapshot in that same tenant. A stale `users.isOwner` value cannot preserve migration access after owner membership revocation. Missing RPC/configuration fails closed with 503; an inactive or non-owner membership is denied with 403. Public API bearer credentials do not satisfy this owner-session requirement.


## Spreadsheet formula safety

CSV exports are intended to be safe to open in common spreadsheet applications. Every header and cell is checked for formula-leading markers (=, +, -, @ and their full-width variants), including markers preceded by whitespace, a byte-order mark, or control characters. Leading tab/CR/LF and other C0/DEL control prefixes are also neutralized by prefixing the exported cell with an apostrophe. This intentionally changes the visible CSV cell representation for spreadsheet safety; the canonical record_json column retains the original RecruitOS field values for a data-preserving RecruitOS import. XLSX exports use explicit OOXML inline-string cells rather than formula cells.

## Atomic owner authorization for every persistence operation

The Worker performs an early `recruitos_assert_integration_owner` check to return a clear authorization response, but that check alone is not the authorization boundary: its row lock ends when that RPC transaction finishes. A membership could otherwise be revoked between the preflight and the subsequent job/chunk/store RPC.

Migration `20261129170000_recruitos_data_migration_atomic_owner_guard.sql` closes that gap. Every customer-facing Data Migration persistence operation now calls an `*_authorized` RPC with the authenticated actor UUID. Each wrapper invokes `recruitos_assert_integration_owner` and delegates to the existing operation in the same database transaction, keeping the active owner-membership row lock until the read or write completes. Direct service-role execution of the unguarded customer-facing RPCs is revoked; only the wrappers remain executable by `service_role`. The platform-only expired-payload purge remains a separate maintenance RPC and is not exposed to workspace sessions.

The Worker repository pins the tenant and validates the actor UUID before calling the wrappers. Job creation, job reads, lists, audit reads, source/preview/error/artifact/attachment chunk writes and reads, store snapshots, import commit, and commit reconciliation all carry the authenticated actor. Chunk append audit events record the currently authenticated owner who performed the append, not the original job creator; the authorized wrapper passes that actor UUID into the append operation in the same transaction. The route-level owner assertion remains as an early fail-closed check, while the database wrapper is the transaction-level authorization boundary.

This migration is source-only and unapplied. Verify it after the existing Public API owner assertion migration in a disposable PostgreSQL database, including a concurrent owner-revocation test that attempts revocation while an import commit is holding the owner-membership lock. Do not enable Data Migration routes or apply this migration to Production until replay, rollback and authenticated two-tenant staging pass.

## Resumable private attachment staging

Private attachment imports persist an encrypted, tenant/job-bound `attachments` manifest chunk before writing any object to Supabase Storage. Each entry binds the stable document ID, a SHA-256 digest of the immutable preview data URL, and a caller-generated private object UUID. The manifest is encrypted with the same tenant/job/kind/index/checksum AES-GCM context as other migration chunks.

Storage writes use the manifest UUID with upsert enabled, so a Worker restart or a lost Storage response can retry the same object without creating an untracked random object. A changed attachment payload for an existing document ID is rejected rather than overwriting the staged object.

Retryable commit failures retain the encrypted manifest and staged private objects for same-job retry. They are not eagerly deleted after a failed commit because another concurrent commit may still be able to complete. Cancelling the import first makes the job terminal, then removes every manifest object; missing objects count as already cleaned, and a failed cleanup can be resumed by repeating cancellation. An otherwise expired job may still use the owner-only cancel action solely to finish this idempotent private-file cleanup; all other expired-job actions remain HTTP 410. Completed jobs never delete manifest objects because they may be referenced by committed document metadata.

The manifest contains storage object IDs but no attachment bytes; the bytes remain in the separately encrypted preview chunks until an explicitly configured payload-retention cleanup. No automatic purge is enabled by default. Manifest chunks are private to the owner-authorized migration repository and are never returned in Admin job responses.


## Consistent export snapshots

Before an export artifact is persisted, the Worker re-reads the tenant's workspace version marker and, when document metadata/attachments are included, the document-store version marker. It compares them with the versions used to build the archive. If an included store changed while the export was being assembled—including while authorized private attachments were being read—the job fails with `DATA_MIGRATION_EXPORT_SNAPSHOT_STALE` and no artifact chunk is written. Start a fresh export job to capture a stable set of records and relationships. This check is tenant-scoped and uses the same active-owner-authorized snapshot RPCs as the initial reads; it does not mutate business data.

