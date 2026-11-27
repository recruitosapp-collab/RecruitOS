# RecruitOS production tenant and data-source reconciliation

Status: **BLOCKED — the production tenant identity is not yet verified against the Render runtime.**

Scope: `recruitosapp-collab/RecruitOS` only. Observed on 2026-11-27 at approximately 18:43 IST. This document records read-only observations. It does not authorize migration, backup overwrite, cutover or Render deletion.

## Render API service observation

The exact service in the requested workspace is:

| Field | Observed value |
|---|---|
| Workspace | `tea-dbuj5hdg1s2s73c16n20` |
| Service | `recruitos-api` |
| Service ID | `srv-dbuut5jl550s73bocf9g` |
| Repository | `https://github.com/recruitosapp-collab/RecruitOS` |
| Branch | `main` |
| Runtime | Node web service |
| Start command | `npm run api` |
| URL | `https://recruitos-api.onrender.com` |
| Health path | `/api/health` |
| Auto-deploy | Disabled |
| Service state | Not suspended |
| Latest inspected live deploy | `dep-dc09s6l6e07s73c4e5pg` |
| Latest live commit | `f39904e4f33bd94b488033fe808fb56ef0f3e59a` |
| Latest live deploy time | 2026-11-20 19:23:06 UTC |

The Render service metadata and deploy history were read successfully. The connected Render tool does **not** expose environment-variable reads or a filesystem/disk inventory. No environment values were returned. In particular, `RECRUITOS_TENANT_ID` could not be read or compared with the two agency rows. No tenant was inferred from service name, branch, agency display name, Preview data or logs.

**Exact manual action required:** open the [exact RecruitOS Render service](https://dashboard.render.com/web/srv-dbuut5jl550s73bocf9g), open its Environment page, and privately copy only the non-secret `RECRUITOS_TENANT_ID` value into a trusted operator shell. Do not paste the UUID into chat, PR comments, logs or source control. Do not change the variable.

A new read-only psql check is available at `supabase/verification/render_tenant_binding_check.sql`. It reads the variable from the local psql process environment and returns only `MATCH/NO_MATCH`, a SHA-256 tenant fingerprint and aggregate counts; it never selects or prints the UUID.

Example on a trusted workstation with a read-only database connection:

```bash
read -rs -p "Render RECRUITOS_TENANT_ID (hidden): " RECRUITOS_TENANT_ID; echo
export RECRUITOS_TENANT_ID
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/verification/render_tenant_binding_check.sql
unset RECRUITOS_TENANT_ID
```

Use the matching fingerprint to reconcile the runtime binding with the inventory below. If the result is `NO_MATCH`, stop. Do not initialize, overwrite or promote any tenant. The command assumes `DATABASE_URL` is already provided by a trusted, read-only operator environment; never put it in source control or chat.

## Supabase read-only inventory

Project: `RecruitOS`, ref `smabksaqfsnycavanyyv`, region `ap-south-1`, status `ACTIVE_HEALTHY`, PostgreSQL 17.12.

- Applied migration history rows: **10**.
- Supabase development branches: **0**.
- Public base tables: **8**.
- Tables with RLS enabled: **8/8**.
- Tables with FORCE RLS: **0/8**.
- Policies observed across the eight public tables: **0**.
- `anon` and `authenticated`: no BYPASSRLS and no table policies observed.
- `service_role`: BYPASSRLS is enabled. Every service-role query must therefore retain explicit tenant filters and authorization checks.
- Private Storage bucket `recruitos-private-documents`: **0 objects** at query time.

Applied migration versions observed:

- `20261118131529` — `recruitos_workspace_store`
- `20261120093942` — `recruitos_ai_credit_ledger_atomic`
- `20261120094115` — `recruitos_ai_credit_rpc_validation`
- `20261120095807` — `recruitos_tenant_admin_foundation`
- `20261124092324` — `platform_workspace_controls`
- `20261124094010` — `recruitos_worker_sessions`
- `20261124115813` — `recruitos_atomic_owner_setup`
- `20261124121244` — `recruitos_atomic_user_updates`
- `20261125063529` — `recruitos_cashfree_worker_payments`
- `20261125063811` — `recruitos_cashfree_worker_payment_fix`

Public tables observed: `agencies`, `ai_credit_ledger`, `platform_admin_audit_events`, `platform_admins`, `platform_workspace_controls`, `recruitos_sessions`, `workspace_memberships`, and `workspace_stores`.

### Tenant/store inventory

Raw tenant UUIDs are intentionally omitted. Fingerprints below are SHA-256 of the agency UUID text. Payload hashes are SHA-256 of PostgreSQL's canonical `jsonb::text` representation. The byte column is PostgreSQL `pg_column_size(payload)`, not logical UTF-8 export size.

| Tenant SHA-256 fingerprint | Stores | Memberships | Active memberships | Durable sessions | AI ledger rows |
|---|---:|---:|---:|---:|---:|
| `a96e7d2f0473a61f2f066e5f8cfbec451416e96a93a44f86183f7ac0f72eda73` | 5 | 1 | 1 | 7 | 0 |
| `2691318abcbec94c94189c0502df57a0413250e2a468ac3789b554dde3f9981e` | 2 | 0 | 0 | 0 | 0 |
| **Total** | **7** | **1** | **1** | **7** | **0** |

Store manifest observed on 2026-11-27:

| Tenant fingerprint | Store key | pg_column_size bytes | Payload SHA-256 |
|---|---|---:|---|
| `a96e7d2f…` | `audit-events` | 6,084 | `80e06fffd80402d50c5f26d836edcba4f0199f4f94e9c6f3e475f6ea90badd4c` |
| `a96e7d2f…` | `roles` | 951 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| `a96e7d2f…` | `settings` | 436 | `bee7260e2fb236518b7f21bfd969d21a6bdc682fe88146fa9c0b2e4715c619cd` |
| `a96e7d2f…` | `users` | 419 | `9f57ff1b022245b416e1f3d72c02fd0990be61d20ca58669e522e235a83167de` |
| `a96e7d2f…` | `workspace` | 4,118 | `b0c39f4a897e9e575fba9fa516bcc9ba5c8031c5f420aec29459289bc4696005` |
| `2691318a…` | `roles` | 951 | `edd682c12e2777f771f4c332a2cff1c6f588bae9a0ece7f3c5d8e1528bf03f27` |
| `2691318a…` | `sessions` | 5 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |

These counts and fingerprints do **not** identify production versus Preview. The populated tenant cannot be presumed to be production, and the tenant with fewer rows cannot be presumed safe to initialize. The Render binding check must match exactly one fingerprint before any source/target decision.

### Private-file inventory

The current Supabase Storage metadata query returned:

| Bucket | Public | Objects | Objects with size metadata |
|---|---:|---:|---:|
| `recruitos-private-documents` | No | 0 | 0 |

The empty-object metadata manifest checksum previously observed is:

`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`

This covers only the empty Supabase object metadata set. It does not inventory Render local files, attached disks, external object stores or object bytes referenced outside Supabase Storage.

The Node API source uses filesystem-backed paths for `users.json`, `workspace.json`, `documents.json`, `roles.json`, `sessions.json`, `audit-events.json`, `settings.json` and the `private-documents` directory. The Render connector cannot inspect those files or attached disks. Their counts and checksums remain unknown.

## Backup status — not created

No encrypted/export backup was generated.

Reasons:

1. The Render `RECRUITOS_TENANT_ID` has not been read and matched to an agency fingerprint.
2. No disposable Supabase development branch or separate staging database is configured.
3. No approved backup-signing or document-encryption key was read or verified.
4. Render filesystem/private files and attached disks remain uninspected.
5. Supabase object count zero is not proof that the Render filesystem is empty.
6. Metadata hashes are not a restorable encrypted backup.

Do not use Preview data to seed production. Do not initialize empty stores over any existing tenant. Preserve the original Render service and all source data.

## Route-parity and sibling-PR reconciliation

- PR #115 remains the main consolidation parent and is still Draft.
- PR #118 remains a Draft reservation PR based on an older #115 commit; do not treat its GitHub mergeable flag as proof that its base is current.
- PR #132 hardens ledger semantics; PR #136 adds the Worker-native Gemini generation slice but deliberately leaves route registration to Platform Foundation.
- PR #139 adds Worker platform-admin read-only/readiness behavior and fail-closed 501 dispatch for enabled-but-unwired route groups.
- PR #141 is the current route-parity/tenant-inventory child of #139. It ports GET-only no-upstream `/api/health`, extracts all literal Node API paths and dynamic route templates into a regression inventory, and documents ownership boundaries.
- PR #140 is an older parallel inventory child of #115. It is not a replacement for the newer #139 → #141 platform dependency chain; avoid merging both inventories blindly.
- The Node API route inventory is source-level evidence only. It does not prove staging or production runtime parity.
- The Worker hard-coded Render fallback remains in place. Do not remove it or delete the service until route parity, encrypted backup/restore, staging E2E, production smoke and rollback evidence all pass.

Cloudflare Worker secrets/bindings are not readable through the connected tool surface available in this run. Do not infer that `GEMINI_API_KEY` or Cashfree sandbox credentials exist. No secret value was accessed or changed.

## Required sequence before cutover

1. Privately read the exact Render `RECRUITOS_TENANT_ID` and run the new psql binding check. Record only the matching fingerprint.
2. If the check returns `NO_MATCH`, stop and reconcile the tenant source with the owner.
3. Inventory every Render JSON store, attached persistent disk and private-file path using a read-only operator export procedure.
4. Produce a signed, encrypted, tenant-bound export with per-store and per-object counts/checksums, schema/migration version, timestamp and backup identity.
5. Restore that export into disposable isolated staging and reconcile every store/object count and checksum.
6. Complete route-by-route Worker parity and two-tenant E2E; keep route flags disabled until each route group passes.
7. Verify backup/restore rollback, production Worker smoke and zero Render upstream traffic.
8. Only then remove the fallback and consider deleting the exact Render service.

**Cutover decision: BLOCKED.** Production tenant identity, complete Render private-file inventory, encrypted backup/restore, disposable staging and production route evidence remain outstanding.


## Fresh main-branch Cloudflare cutover verification — 2026-11-27, approximately 19:00 IST

This section distinguishes the current `main` branch from unmerged Draft PR branches. PR branch implementation is not production or main-branch parity.

### Current main source fingerprints

| Source | Main blob SHA | Verified observation |
|---|---|---|
| `server/index.js` | `3c88910bdd8b1a3c3adacecf091836c0f36818ec` | Node API remains the authoritative running API source; 24 distinct literal API path strings and 10 dynamic pathname matchers were extracted for the route inventory. |
| `worker.js` | `a62684bb4f5d2eeabd7a4af41b582a1a277b664f` | Worker imports native auth/session, documents/private storage, workspace, team and settings handlers. Their route groups require their respective flags and tenant/Supabase bindings. |
| `wrangler.jsonc` | `f31adcb3b83341f186f2500fd2a302f803942ca4` | Declares the Worker entry point and static `ASSETS` binding only; no Supabase service binding or non-secret route configuration is declared in this file. Dashboard-managed secrets/bindings were not readable. |
| `.github/workflows/cloudflare-production-deploy.yml` | `e37bfe1957efec5b074e092d374566ec2ad5170c` | The current main workflow still calls `https://recruitos-api.onrender.com/api/health` and `/api/auth/setup-status` as pre-deploy checks, then verifies the Worker API proxy after deploy. It deploys from `production-readiness`. |

### Main-branch routing state

- Main `worker.js` has one hard-coded `PRODUCTION_API_ORIGIN = https://recruitos-api.onrender.com` constant.
- For production API requests, `RECRUITOS_API_ORIGIN` falls back to that constant when unset.
- Main has a no-upstream `GET /api/edge-health` endpoint, but the `/api/health` alias is not yet in main. PR #137 is a health-only Draft source change; PR #141 selectively ports it on its own unmerged child branch.
- Native Worker dispatch currently exists in main for auth/session, documents/private files, workspace, team/roles/users/audit and settings. Other Node API route families still reach the configured legacy API proxy on main.
- PR #139/#141 add additional Worker platform/readiness and route-inventory work on Draft branches; that work must not be represented as deployed or merged.
- The parity regression test in PR #141 initially contained an over-escaped dynamic-matcher regex. PR #142 corrects that exact test file. PR #144 is being safely stacked after #142 because its changed paths do not overlap the parity-test correction.

### Fresh read-only database verification

The corrected, non-fanout inventory query reconfirmed the two tenant fingerprints and aggregate counts in the tables above:

| Tenant fingerprint | Store rows | Memberships | Active memberships | Durable sessions | AI ledger rows |
|---|---:|---:|---:|---:|---:|
| `a96e7d2f0473a61f2f066e5f8cfbec451416e96a93a44f86183f7ac0f72eda73` | 5 | 1 | 1 | 7 | 0 |
| `2691318abcbec94c94189c0502df57a0413250e2a468ac3789b554dde3f9981e` | 2 | 0 | 0 | 0 | 0 |

The private bucket query against `storage.objects` returned zero objects. The eight public tables all have RLS enabled, none has FORCE RLS, and the current `pg_policies` inventory contains zero policies. `service_role` has `BYPASSRLS=true`; therefore service-role query predicates and application authorization remain mandatory. The `pgcrypto` extension is installed in the `extensions` schema, matching the read-only tenant-fingerprint check.

The Supabase project still reports 10 applied migration-history rows and zero development branches. No migration was applied during this run.

### Cutover decision remains BLOCKED

The Render connector still does not expose the exact service's environment-variable values or filesystem/attached-disk contents. The live `RECRUITOS_TENANT_ID` therefore remains unverified, and no Render JSON-store/private-file export, encrypted backup, or restore manifest exists. Supabase inventory fingerprints are not a backup.

No Cloudflare deployment or production workflow was run. Do not remove the Render fallback, change production traffic, initialize missing stores, import Preview data, or delete the exact Render service until tenant identity, source export, encrypted backup/restore, disposable staging E2E, production smoke and rollback gates are all evidenced.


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
