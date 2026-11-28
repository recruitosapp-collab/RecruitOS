# RecruitOS Integrations & Data Migration Jobs

Status: implementation draft; Worker route and SQL migration are not enabled in a deployed environment.

## Scope

The first adapter is generic. It does not claim a verified connector for any ATS, HRMS or CRM vendor. Operators map source headers to RecruitOS field names and validate relationships before commit.

Supported workspace collections:

- Clients, requirements, candidates and interviews.
- Agreements, placements, invoices, collections, recruiters and vendors.
- Optional document metadata.
- Optional private document attachments in signed JSON archives only.

The portable contract deliberately excludes user accounts, password hashes, sessions, authentication tokens, API keys, provider credentials, role definitions, memberships, workspace settings, audit history and AI credit/subscription balances. AI credits and payments are not transferable business records.

## Formats

### JSON archive

- archiveType: recruitos-data-archive
- schemaVersion: 1.0.0
- source: system, tenant ID and environment (preview or production)
- records: supported collection arrays with stable IDs and relationship IDs preserved
- documents: optional metadata and, only with explicit authorization, attachment data URLs
- integrity: HMAC signature over the complete archive manifest and records

RecruitOS-origin archives must have a valid signature. A signed Preview-origin archive is rejected by a production Worker. Production-to-production tenant migration is owner-authorized and still writes only to the currently authenticated target tenant.

### CSV and XLSX

CSV and XLSX jobs operate on one selected entity per job. Exports include a signed provenance row/manifest and a record_json cell so stable IDs, relationship IDs and nested fields survive round trips. CSV formula-leading cells are escaped.

The XLSX adapter writes a single Records worksheet and imports the first worksheet. It supports ordinary OOXML workbooks with stored or DEFLATE ZIP entries where the Worker runtime exposes DecompressionStream('deflate-raw'). It does not evaluate formulas, macros, external links or embedded objects. Unsupported ZIP compression is rejected.

### Generic field mapping

Mapping is a JSON object from source header to RecruitOS field, for example:

    {
      "Candidate Name": "name",
      "Email Address": "email",
      "Client Reference": "clientId"
    }

Matching field names are accepted without an explicit mapping. Nested record data may be supplied in record_json. Unknown entity collections are rejected. Relationship IDs must resolve either inside the import or in the destination tenant's existing workspace.

## Worker API

All routes are under /api/data-migration and require an active workspace owner session, same-origin mutation requests, the current Worker tenant, Supabase server binding, document encryption key and archive signing key. The route flag is default-off:

RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED

- GET /api/data-migration/jobs?limit=20 — list recent tenant jobs.
- POST /api/data-migration/jobs — create an import or export job; Idempotency-Key is mandatory.
- GET /api/data-migration/jobs/:id — read status and contiguous upload/download progress.
- GET /api/data-migration/jobs/:id/events — read tenant-scoped append-only audit events for the job.
- POST /api/data-migration/jobs/:id/chunks — append one 256 KiB source chunk with SHA-256; upload is resumable and chunk indexes must be contiguous.
- POST /api/data-migration/jobs/:id/preview — parse, map, validate and duplicate-check without mutating workspace data.
- POST /api/data-migration/jobs/:id/commit — commit a previewed import with { "confirm": true }.
- GET /api/data-migration/jobs/:id/download?after=-1 — retrieve resumable export artifact chunks.
- POST /api/data-migration/jobs/:id/cancel — cancel a non-terminal job.

Current limits: 50 MB source/artifact, 256 KiB chunks, 200 chunks, 100,000 tabular rows, 100 records per preview chunk, 7-day job expiry metadata. A physical retention cleanup job is not included yet.

## Import semantics

1. Create an idempotent tenant job.
2. Upload ordered source chunks. Replaying an identical chunk is safe; a different payload at an existing index is rejected.
3. Preview parses the source, applies field mapping, rejects credential-like fields, validates relationship references, and detects duplicates by stable ID and entity-specific natural keys.
4. Existing duplicates are skipped; they are never overwritten. Validation errors block commit.
5. Commit re-reads the current workspace and uses optimistic updated_at checks. Workspace, document metadata and audit store writes occur in one database RPC transaction. A concurrent edit blocks the commit rather than overwriting newer data.
6. Successful commit is idempotent. The job and workspace audit event record the actor and imported collection counts.

The first version is merge-only. It does not provide replace/delete semantics or destructive overwrite modes.

## Documents and attachments

Document metadata is excluded unless includeDocuments is explicitly true. Attachment transfer is available only for signed JSON archives and requires all of:

- includeDocuments: true
- includeAttachments: true
- confirmSensitiveData: true

Export reads the source file only through the current tenant's private document repository. Import writes a new encrypted object under the destination tenant's storage derivation and replaces the source key. Source storage paths/keys are never exported. If attachment transfer is not authorized or no attachment bytes are present, imported metadata is marked as needing a re-upload; a source tenant storage key is never reused.

## Persistence and security

The migration creates data_migration_jobs, data_migration_job_chunks and data_migration_job_events. Tables use RLS + FORCE RLS; direct browser and service-role table access is revoked. All access uses tenant-parameterized SECURITY DEFINER RPCs with pinned search paths. Job chunks and job events are append-only. The import apply RPC atomically writes workspace, documents and audit stores with optimistic concurrency checks.

No migration is applied to the shared Supabase project as part of this draft. Apply only to a disposable staging branch, test concurrency and rollback, then coordinate a reviewed rollout. Never import a signed Preview-origin archive into production.
