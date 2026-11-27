# RecruitOS production tenant and data-source reconciliation

Status: **BLOCKED — production tenant identity is not yet verified against the Render runtime**.

Scope: `recruitosapp-collab/RecruitOS` only. This document records read-only observations made on 2026-11-27. It does not authorize migration, backup overwrite, cutover or deletion of the Render service.

## Render API service observation

The connected Render workspace is `tea-dbuj5hdg1s2s73c16n20`. The exact service `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) exists in that workspace.

Read-only service metadata reports:

- Repository: `https://github.com/recruitosapp-collab/RecruitOS`
- Branch: `main`
- Runtime: Node
- Start command: `npm run api`
- Health path: `/api/health`
- Auto-deploy: off
- Service: not suspended
- Latest inspected live deploy: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, created 2026-11-20 19:23:06 UTC.

The available Render connector exposes service metadata and deploy history, but **does not expose environment-variable reads**. Therefore the value of `RECRUITOS_TENANT_ID` could not be read or reconciled in this run. No tenant was inferred from the service name, repository branch, agency name or Preview data.

Manual non-secret verification required: open [the exact RecruitOS Render service Environment page](https://dashboard.render.com/web/srv-dbuut5jl550s73bocf9g) and compare the `RECRUITOS_TENANT_ID` UUID with the exact `public.agencies.id` values below. Do not copy any secret values into GitHub or chat. Do not change the variable during this verification.

## Supabase read-only inventory

Project: `RecruitOS`, ref `smabksaqfsnycavanyyv`, region `ap-south-1`, status `ACTIVE_HEALTHY`.

- Applied migrations: **10**.
- Development branches: **0**.
- Public tables observed: **8**.
- RLS enabled: **8/8**.
- Security Advisor: **8** `rls_enabled_no_policy` findings.
- Private Storage bucket `recruitos-private-documents`: **0 objects, 0 bytes** at query time.

### Agency/store inventory

The two agency rows are distinct. The Preview agency is not a production source and must never be copied into production.

| Agency label | Exact agency UUID | Store rows | Payload record counts | Membership rows | Durable session rows | AI ledger rows |
|---|---|---:|---|---:|---:|---:|
| RecruitOS | `[redacted tenant UUID]` | 2 | roles: 9; sessions store: 0 | 0 | 0 | 0 |
| RecruitOS Preview | `[redacted tenant UUID]` | 5 | audit-events: 73; roles: 9; users: 1; workspace arrays: clients 2, candidates 1, interviews 1, requirements 1; settings present | 1 | 7 | 0 |

Observed store payload byte lengths (not checksums): RecruitOS roles 2,906 bytes and sessions 2 bytes; Preview audit-events 22,646 bytes, roles 2,906 bytes, settings 419 bytes, users 411 bytes and workspace 9,305 bytes.

The named `RecruitOS` agency is only a candidate. It has no membership rows, no durable session rows and only `roles` plus an empty `sessions` JSON store. The richer Preview agency has one membership, seven durable sessions and five JSON stores. **Neither observation proves which UUID is configured in the live Render environment.** The RecruitOS-labeled agency also has no `users`, `workspace`, `documents`, `audit-events` or `settings` store rows. These missing rows must not be interpreted as empty business data: the corresponding Node service may still hold the source records in its local JSON files.

### Private-file limitation

The Supabase private bucket currently contains zero objects. This does **not** prove the Render Node service has no local private files: `server/privateFileStorage.js` uses a filesystem-backed private-document directory, and the available Render connector cannot inspect the service filesystem or attached runtime data. No Render filesystem inventory or private-file checksum was created.


### Supabase JSON-store SHA-256 inventory fingerprints

Read-only fingerprints were computed on 2026-11-27 at approximately 12:32 UTC using PostgreSQL `pgcrypto.digest(convert_to(payload::text,'UTF8'),'sha256')`. These hashes cover the current `workspace_stores.payload` JSONB text representation only. They are not an encrypted backup, do not cover Render filesystem data, and cannot be used to restore a store.

| Agency | Store | Payload bytes | Array records | SHA-256 |
|---|---|---:|---:|---|
| RecruitOS | roles | 2,906 | 9 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| RecruitOS | sessions | 2 | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| RecruitOS Preview | audit-events | 22,646 | 73 | `80e06fffd80402d50c5f26d836edcba4f0199f4f94e9c6f3e475f6ea90badd4c` |
| RecruitOS Preview | roles | 2,906 | 9 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| RecruitOS Preview | settings | 419 | 0 | `bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd` |
| RecruitOS Preview | users | 411 | 1 | `9f57ff1b022245b416e1f3d72c02fd0990be61d20ca58669e522e235a83167de` |
| RecruitOS Preview | workspace | 9,305 | 5 array entries | `b0c39f4a897e9e575fba9fa516bcc9ba5c8031c5f420aec29459289bc4696005` |

The Preview workspace object also contains six `workspaceData` object keys; the array-record column does not count those object keys. These fingerprints are a point-in-time comparison aid only. Production identity remains unresolved until the Render tenant variable is matched.

## Backup and migration status

- No production export was performed.
- No encrypted backup or export SHA-256 manifest was created. The Supabase JSON-store fingerprints above are inventory metadata only.
- No source-store payload was copied or overwritten.
- No Supabase migration was applied.
- No Preview data was promoted.
- No Render filesystem or service was changed.

The observed row counts and payload byte lengths are inventory metadata only; they are not a backup, a checksum, or proof of recoverability.

## Required sequence before cutover

1. Read the non-secret `RECRUITOS_TENANT_ID` value from the exact Render service Environment page and compare it byte-for-byte (UUID-normalized) with `public.agencies.id`.
2. If it matches neither agency, stop and reconcile the production identity before any export/import. If it matches Preview, do not promote Preview data; establish the actual production source with the owner.
3. Inventory all Render JSON stores (`users.json`, `workspace.json`, `documents.json`, `roles.json`, `sessions.json`, `audit-events.json`, `settings.json`) and the local `private-documents` directory using a read-only export procedure.
4. Produce an encrypted, tenant-bound export and SHA-256 manifest; record per-store counts, private-file counts/bytes/checksums and a restore-verification result. Keep the original Render service and data intact.
5. Compare the export against Supabase by tenant and store key. Never initialize empty Supabase stores over a populated Render store, and never overwrite a populated target without a reviewed, reversible merge plan.
6. Only after isolated staging parity, backup/restore, rollback and production smoke gates pass may traffic or the Render fallback change.

## Runtime access blockers

- Render environment-variable read is not available through the connected Render tool surface.
- Render filesystem/private-file inventory is not available through the connected tool surface.
- Cloudflare read-only API access was available in this run. The live Worker script/settings and non-secret binding metadata were inspected without reading secret values; see the Cloudflare live Worker inventory below.
- The connected Supabase project has no development branches or separate disposable RecruitOS project. Its current RLS-without-policy findings make it unsafe for draft migration/restore drills.


## Cloudflare live Worker inventory — read-only, 2026-11-27

The connected Cloudflare account has one Worker script, `recruitos`, on the `recruitos-app.workers.dev` subdomain. Its settings report the `RECRUITOS_TENANT_ID` binding as plain text. The value was compared in memory to the two observed `public.agencies.id` values and matched the **RecruitOS-labeled agency**; only its SHA-256 fingerprint `2691318abcbec94c94189c0502df57a0413250e2a468ac3789b554dde3f9981e` was retained. This does not establish the Render service's environment value and must not be used to infer it.

The Worker `SUPABASE_URL` binding matched the connected RecruitOS Supabase project, and the non-secret private-bucket binding matched `recruitos-private-documents`. The following configuration blockers were observed by binding name only:

- 0 of 10 Worker route flags are present.
- `RECRUITOS_BACKUP_SIGNING_KEY`, `GEMINI_API_KEY` and `RECRUITOS_PREVIEW_TENANT_ID` are absent.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is present and false; the currently deployed script does not reference that variable.
- The deployed Worker script source still contains the hard-coded Render origin and does not include the `/api/health` alias added in source PR #141. Only `/api/edge-health` is native in the deployed script.
- Cloudflare has no D1 database, KV namespace, Durable Object namespace, Queue or custom Worker domain. R2 is not enabled (read-only list returned error 10042). The `recruitos-app.workers.dev` subdomain is present.

This independent Worker binding match is **not** confirmation of Render's `RECRUITOS_TENANT_ID`. Render environment-variable reads and Render filesystem/private-file inspection remain unavailable through the connected tool surface. Do not migrate or initialize any missing RecruitOS stores, do not copy Preview data, and do not create an encrypted backup until the exact Render tenant and all source files are reconciled.

## Supabase store manifest — read-only, 2026-11-27

The following point-in-time manifest uses agency labels and SHA-256 fingerprints rather than raw tenant UUIDs. Payload values were not read into the report.

| Agency label | Tenant fingerprint (SHA-256) | Store key | Text bytes | Payload SHA-256 |
|---|---|---|---:|---|
| RecruitOS | `2691318abcbec94c94189c0502df57a0413250e2a468ac3789b554dde3f9981e` | `roles` | 2,906 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| RecruitOS | same | `sessions` | 2 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| RecruitOS Preview | `a96e7d2f0473a61f2f066e5f8cfbec451416e96a93a44f86183f7ac0f72eda73` | `audit-events` | 22,646 | `80e06fffd80402d50c5f26d836edcba4f0199f4f94e9c6f3e475f6ea90badd4c` |
| RecruitOS Preview | same | `roles` | 2,906 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| RecruitOS Preview | same | `settings` | 419 | `bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd` |
| RecruitOS Preview | same | `users` | 411 | `9f57ff1b022245b416e1f3d72c02fd0990be61d20ca58669e522e235a83167de` |
| RecruitOS Preview | same | `workspace` | 9,305 | `b0c39f4a897e9e575fba9fa516bcc9ba5c8031c5f420aec29459289bc4696005` |

**Tenant-level interpretation:**

- The RecruitOS-labeled agency currently has only `roles` and `sessions` workspace-store rows (2 rows, 2,908 text bytes), zero active memberships, zero durable `recruitos_sessions` rows and zero AI-credit ledger entries.
- The Preview agency has `audit-events`, `roles`, `settings`, `users` and `workspace` (5 rows, 35,687 text bytes), one active membership, seven durable sessions and zero AI-credit ledger entries. These are Preview records and must not be copied into production.
- Neither tenant has a `documents` workspace-store row in this inventory. The private Supabase bucket `recruitos-private-documents` is non-public and currently has zero objects/zero metadata bytes.
- The Worker tenant binding matches the RecruitOS fingerprint above. The Render service tenant is still unknown; if it also resolves to RecruitOS, the missing users/workspace/settings/audit/documents stores must be reconciled from the Render source before any initialization. Do not assume they are empty.
- This manifest and the read-only SQL inventory are checksums/counts, **not an encrypted or restorable backup**. Render JSON files and local private documents remain uninspected.



## Safe Render tenant-binding verification

The companion read-only psql script is `supabase/verification/render_tenant_binding_check.sql`. Run it from the exact RecruitOS Render service environment after privately confirming `RECRUITOS_TENANT_ID`; it reports only a tenant fingerprint and aggregate counts, never the UUID. It performs no DDL or DML. The Render connector cannot read the environment value, so this check has not yet been executed.

## Encrypted tenant export utility (added 2026-11-27)

A fail-closed, read-only exporter is available at `scripts/renderDataBackup.js`. It is designed to be run from the exact RecruitOS Render service shell after the operator has privately verified that the service's explicit `RECRUITOS_TENANT_ID` matches one `public.agencies.id` row. The exporter does not use the `cloudStore.js` default tenant and does not initialize missing stores.

### Scope and safeguards

- Reads the exact agency row and every existing `workspace_stores` row for the explicit tenant.
- Reads tenant-filtered `workspace_memberships`, `recruitos_sessions`, `ai_credit_ledger`, `platform_workspace_controls`, and `platform_admin_audit_events` rows. The platform-admin audit table is filtered by `target_tenant_id`.
- Lists and downloads every object under that tenant's `recruitos-private-documents` prefix. It verifies each object's existing RFS1 AES-256-GCM envelope with the configured document key and records the plaintext checksum without exporting plaintext separately.
- Inventories local files under the directory containing `RECRUITOS_DATA_FILE`, including the local `private-documents` directory and its `.document-key` if present. Symlinks, incomplete `.tmp/.partial` files, missing private-document references, duplicate/unsafe paths, and unsupported storage entries fail closed.
- Records missing JSON store keys rather than synthesizing empty stores. It does not mutate Supabase, Storage, local source files, or the tenant.
- Excludes global `platform_admins` because it is not tenant-owned; that global control-plane dataset needs its own separately reviewed backup scope.
- Does not inspect arbitrary Render disk mount points outside the configured data directory. Those must be inventoried separately before cutover.
- The archive is gzip-compressed and AES-256-GCM encrypted with a separate 32-byte backup key. Its adjacent public manifest contains only a tenant SHA-256 fingerprint, aggregate counts, per-entry path fingerprints/checksums and an HMAC; the raw tenant UUID and data remain inside the encrypted archive.
- Hard limits: 128 MiB source bytes, 160 MiB encrypted archive, 10,000 entries, and the existing 15 MiB private document limit. Exceeding a limit stops the export; it does not create a partial backup.

### Required existing runtime configuration

The exporter deliberately refuses to run unless all of the following are already available in the exact service/operator environment:

- `RECRUITOS_TENANT_ID` — explicit tenant UUID; no default is accepted.
- `SUPABASE_URL` and `SUPABASE_SECRET_KEY` — existing service-side Supabase connection.
- `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` — existing canonical base64 32-byte document key.
- `RECRUITOS_BACKUP_ENCRYPTION_KEY` — separately generated and securely stored canonical base64 32-byte backup key; never commit or paste it into GitHub/chat.
- `RECRUITOS_BACKUP_OUTPUT_DIR` — an existing absolute destination outside the source data directory.
- `RECRUITOS_BACKUP_DURABLE_TARGET_CONFIRMED=true` — operator attestation only after verifying that the destination is a durable mounted/off-service location, not the ephemeral service filesystem.

Run only after the tenant-binding check has been performed in the same exact service environment:

```bash
node scripts/renderDataBackup.js
```

The command prints only the tenant fingerprint, counts, filenames, byte totals and SHA-256 checksum. Keep both the `.rbackup` and adjacent `.manifest.json` together. Preserve a separate copy of the backup key in the approved secret manager. Do not restore this export into production or another tenant; verify it in an isolated staging tenant first.

### Verification evidence and current blocker

- Added provider-independent tests in `server/renderDataBackup.test.js` for AES-GCM round-trip, tenant mismatch, tamper detection, wrong key, unsafe/duplicate paths, public-manifest HMAC/checksums, private document GCM verification, missing-store preservation, and malformed tenant rejection.
- Test command: `node --test server/renderDataBackup.test.js`.
- This automation run has not executed the exporter against Render or Supabase and has not created an encrypted backup. The connected Render integration does not expose `RECRUITOS_TENANT_ID`, attached-disk contents, or environment secret values; no approved durable destination or backup key was verified. The current Supabase project has no disposable development branch. The utility is a reviewable implementation, not evidence of a completed backup.
- No production data was copied, overwritten, initialized, migrated or deleted. Render remains intact. A separate restore/rollback rehearsal is still required before any Cloudflare cutover.


## Fresh production-source and security recheck (2026-11-27)

A new read-only inventory was run against the connected RecruitOS Supabase project and the exact Render service metadata. It does not resolve which of the two agency tenants is the live production tenant because the Render integration cannot read the service's `RECRUITOS_TENANT_ID` value.

### Supabase source counts

- Project status: `ACTIVE_HEALTHY`; region `ap-south-1`; PostgreSQL `17.12.0.000`.
- Applied migrations: 10; disposable development branches: 0.
- Agency fingerprint `2691318abcbec94c94189c0502df57a0413250e2a468ac3789b554dde3f9981e`: 2 stores (`roles,sessions`), 0 memberships, 0 durable sessions, 0 AI ledger rows, 0 private objects.
- Agency fingerprint `a96e7d2f0473a61f2f066e5f8cfbec451416e96a93a44f86183f7ac0f72eda73`: 5 stores (`audit-events,roles,settings,users,workspace`), 1 membership (active), 7 durable sessions, 0 AI ledger rows, 0 private objects.
- Private bucket checked: `recruitos-private-documents`; both tenant prefixes currently have 0 objects.

The counts are evidence of current database contents only; neither fingerprint is labelled production or Preview.

### Database authorization finding

The read-only catalog query returned 8 public tables, all 8 with RLS enabled, 0 with FORCE RLS, and 0 public RLS policies. The security advisor independently reports 8 `rls_enabled_no_policy` findings. The `service_role` is not a superuser but has `BYPASSRLS=true`.

This is a release blocker, not permission to add broad policies or alter the shared database. Every service-role read/write must retain explicit tenant filters and be covered by tenant-isolation tests; tenant-scoped RPCs and a reviewed RLS/grant design remain required before cutover.

### Exact Render service metadata

- Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`, workspace `tea-dbuj5hdg1s2s73c16n20`.
- Status: active and not suspended; plan `free`; one instance; region `oregon`.
- Branch `main`; auto deploy off; build `npm ci`; start `npm run api`; health path `/api/health`.
- Latest observed successful deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, 2026-11-20.
- The Render service metadata response does not expose environment-variable values or attached-disk inventory. No value for `RECRUITOS_TENANT_ID` was read, no disk attachment was assumed, and no environment setting was changed.

### Exporter status

The encrypted exporter and regression cases are now carried on the platform dependency branch. The utility reads the explicit tenant environment, validates the agency row, exports tenant-filtered relational rows and workspace stores, inventories tenant-prefixed private objects, verifies their RFS1 AES-GCM payloads, and includes local files under the configured data directory. It records missing store keys without creating them. The global `platform_admins` table and arbitrary disk mount points outside the data directory are intentionally outside this tenant export and require separate review.

No backup has been created in this run: the Render tenant environment, document/backup key presence, and a durable off-service output destination are not verifiable through available read-only integrations. The exporter has not been run against the connected shared Supabase project. No source data was mutated.


## Additional export safety gates (2026-11-27)

The tenant export utility now requires two explicit operator attestations before it reads source rows or writes an archive:

- `RECRUITOS_BACKUP_SOURCE_QUIESCED=true`: the exact Render service and every other writer for this tenant are in a verified read-only/maintenance window. The exporter uses multiple paginated PostgREST reads and Storage downloads; it does not claim a database-wide repeatable-read snapshot. Do not set this flag while any API, Worker or operator process can mutate the tenant.
- `RECRUITOS_BACKUP_LOCAL_SCOPE_CONFIRMED=true`: the entire directory containing `RECRUITOS_DATA_FILE` has been inspected and confirmed to belong exclusively to the explicit `RECRUITOS_TENANT_ID`. `localFiles()` recursively exports files under that directory, including legacy JSON stores and `private-documents`; never attest this if the directory can contain another tenant's or another application's data.

Both are operator confirmations, not runtime proofs. The exporter still verifies the explicit agency row, tenant predicates, object prefix, encryption envelopes, archive checksums and tenant-bound restore identity. If the maintenance window or tenant-exclusive local directory cannot be established, do not run the export. Keep the Render service and source data intact.

Backup verification now also requires an explicit expected restore tenant UUID; callers cannot omit the tenant check. Public-manifest HMAC comparison uses a fixed-length timing-safe comparison.


The exporter local-file allowlist is restricted to the configured users file, the six sibling JSON stores used by server/index.js, and the private-documents directory. Unexpected top-level files (including dotenv files, source code, node_modules or unrelated app data) stop the export instead of being packaged. Local file reads use no-follow opens and compare file identity/size/timestamps before and after reading; symlinks, concurrent file changes and oversized local inventories fail closed.


The exporter also pins the Supabase API host to the connected RecruitOS project ref `smabksaqfsnycavanyyv` and requires an explicit SHA-256 fingerprint copied from the independent tenant-binding check plus `RECRUITOS_BACKUP_PRODUCTION_TENANT_CONFIRMED=true`. This is an additional operator attestation that the matched Render tenant is the production tenant, not Preview. The fingerprint must equal the normalized `RECRUITOS_TENANT_ID` hash; the script refuses a different tenant or Supabase project before reading rows.

The required production identity attestation is supplied as `RECRUITOS_BACKUP_PRODUCTION_TENANT_CONFIRMED=true` together with `RECRUITOS_BACKUP_EXPECTED_TENANT_SHA256` copied from the independent binding check. The exporter compares that fingerprint with the explicit Render tenant UUID and refuses any other value. It also refuses a Supabase URL whose host is not the verified RecruitOS project ref `smabksaqfsnycavanyyv`.


## 2026-11-27 — local source completeness and private-reference verification

The encrypted Render exporter now refuses a missing configured local data directory by default. If an operator inspects the exact service filesystem and confirms that no local JSON/private-file source exists, the run may explicitly set `RECRUITOS_BACKUP_LOCAL_DATA_ABSENT_CONFIRMED=true`; this does not replace the existing production-tenant, quiescence, local-scope, key and durable-destination gates. A missing directory is never silently treated as an empty source.

The exporter also parses an existing local `documents.json` store and verifies every `privateFile` reference against either its hash-named local `.enc` file or the same tenant's verified Supabase Storage object. Missing references, invalid JSON and missing storage objects stop the backup before archive creation. The verified local private-reference count is included in the encrypted manifest and authenticated public manifest.

New regression cases cover the missing-directory gate, local and remote private-object resolution, and manifest reference-count tampering. These are code/test artifacts only: no Render export, encrypted backup, restore, database mutation or production cutover was performed.


## 2026-11-27 20:55 IST — fresh read-only source recheck

The connected RecruitOS Supabase project was queried again without mutations. The project remains `ACTIVE_HEALTHY` in `ap-south-1`; the migration history contains 10 applied versions and the project has zero development branches. No migration was applied in this run.

The per-agency query returned only labels and aggregate counts:

| Agency label | Existing store rows | Store keys | Membership rows | Active memberships | Durable sessions | AI ledger rows |
|---|---:|---|---:|---:|---:|---:|
| RecruitOS | 2 | `roles,sessions` | 0 | 0 | 0 | 0 |
| RecruitOS Preview | 5 | `audit-events,roles,settings,users,workspace` | 1 | 1 | 7 | 0 |

These are current database observations, not a production/Preview identity decision. The exact Render service metadata still does not expose `RECRUITOS_TENANT_ID`, environment secrets or filesystem/disk contents. The Render tenant therefore remains unconfirmed; Preview rows must not be copied into the RecruitOS-labeled agency.

The Supabase Security Advisor again reports 8 `rls_enabled_no_policy` findings across the 8 public tables. This remains a release blocker. No broad policies, grants, tenant-store initialization or production DDL/DML were applied.

No encrypted Render backup, local filesystem inventory, private-document export, restore or checksum manifest was created. The source-quiescence, tenant-identity, local-scope, key-management and durable-destination gates remain unmet.
