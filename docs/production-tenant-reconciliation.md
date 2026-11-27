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
| RecruitOS | `9d2aa51c-c29c-4602-8d2c-60a19c482218` | 2 | roles: 9; sessions store: 0 | 0 | 0 | 0 |
| RecruitOS Preview | `6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43` | 5 | audit-events: 73; roles: 9; users: 1; workspace arrays: clients 2, candidates 1, interviews 1, requirements 1; settings present | 1 | 7 | 0 |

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

