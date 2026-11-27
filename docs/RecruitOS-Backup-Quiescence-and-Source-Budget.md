# RecruitOS production backup quiescence and source-budget gates

Status: implemented on the Cloudflare migration dependency branch; runtime export and restore remain blocked until the exact Render production tenant and data source are reconciled.

## Why these gates exist

A tenant backup can be cryptographically valid and still be operationally inconsistent if writes continue while the exporter reads workspace stores, sessions, audit events, relational tables and private files. A missing local data directory or absent workspace store must also be an explicit inventory result, not silently interpreted as proof that no source data exists.

## Required operator attestations

The exporter now refuses to start unless:

- `RECRUITOS_BACKUP_WRITES_QUIESCED=true` and `RECRUITOS_BACKUP_QUIESCENCE_REFERENCE` identify the approved maintenance/read-only window after API and background writers have been stopped.
- `RECRUITOS_BACKUP_DURABLE_TARGET_CONFIRMED=true` remains set only after the destination is confirmed durable and outside the source data directory.
- If the configured local data root is absent, `RECRUITOS_BACKUP_LOCAL_DATA_ABSENCE_CONFIRMED=true` and `RECRUITOS_BACKUP_LOCAL_DATA_ABSENCE_REFERENCE` are required.
- If one or more expected workspace stores are absent, `RECRUITOS_BACKUP_MISSING_STORES_CONFIRMED=true` and `RECRUITOS_BACKUP_MISSING_STORES_REFERENCE` are required.

These values are operator attestations, not automatic proof that writes have stopped or that a missing store is expected. The backup manifest records the references so the export can be tied to the approved maintenance and reconciliation evidence. Never set them merely to bypass a failed preflight.

## Source-byte budget

The 128 MiB source budget is now shared across:

- Agency and tenant workspace-store rows.
- Tenant-scoped relational rows.
- Private Storage metadata and encrypted object blobs.
- Local Render data files.

Supabase row pages are reduced to 100. Storage blob size is checked before `arrayBuffer()`. Local files are opened and read in 64 KiB chunks after reserving their stat size; size or modification changes during reading fail closed. The final archive still independently enforces its exact source and encrypted-size limits.

## Backup verification

The exporter continues to:

- Bind the archive to the explicit `RECRUITOS_TENANT_ID` and verify exactly one matching agency.
- Preserve missing-store information; it never creates empty source stores.
- Verify private-document AES-GCM envelopes.
- Encrypt the archive with AES-256-GCM using a separate backup key.
- Sign the public manifest with HMAC-SHA-256.
- Decrypt and verify the completed archive and manifest before reporting success.
- Refuse to overwrite an existing backup file.

The global `platform_admins` allowlist remains outside the tenant archive and requires a separately reviewed control-plane backup scope. Arbitrary Render disk mounts outside `RECRUITOS_DATA_FILE`'s configured data directory also remain a separate inventory requirement.

## Verification evidence

Test command:

```bash
node --test server/renderDataBackup.test.js
```

New regression cases cover cumulative source-budget enforcement, mandatory write-quiescence attestation, explicit local-data-root absence attestation, and source-budget-before-materialization ordering. This run authored the tests but did not execute the Node test runner or create an archive against Render/Supabase.

## Current release blockers

- Render's exact `RECRUITOS_TENANT_ID` is not readable through the connected Render integration.
- Render's attached disk mounts and arbitrary external file sources have not been inventoried.
- No approved durable backup destination or backup key has been verified.
- No disposable Supabase development branch is available.
- No encrypted backup has been created and no isolated restore rehearsal has passed.

Do not migrate data, enable production Worker routes, remove the Render fallback, or delete the Render service until those blockers are cleared.
