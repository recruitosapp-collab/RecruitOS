# RecruitOS Production-to-Source Migration Ledger Reconciliation

Date: 2026-12-06  
Repository: `recruitosapp-collab/RecruitOS`  
Scope: read-only reconciliation; no database changes.

## Evidence sources

- Production Supabase project: `smabksaqfsnycavanyyv`, status `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Production migration ledger: read-only `list_migrations` result, 11 versions.
- Source inventory: `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`, pinned to source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`, tree `336e744dc302f581a7404425795d3c98064cc36a`.
- Source manifest verification: `docs/RECRUITOS_MIGRATION_MANIFEST_VERIFICATION.md`, 41/41 path/blob matches against the pinned Git tree.

## Comparison

The live Production ledger contains these 11 versions:

| Production version | Present in pinned 41-file source manifest |
|---|---|
| `20261118131529` | Yes |
| `20261120093942` | No |
| `20261120094115` | No |
| `20261120095807` | No |
| `20261124092324` | No |
| `20261124094010` | No |
| `20261124115813` | No |
| `20261124121244` | No |
| `20261125063529` | No |
| `20261125063811` | No |
| `20261130084827` | Yes |

Result: 2 of 11 Production ledger versions are represented by the pinned source manifest; 9 Production ledger versions are not represented by a filename/version in that manifest. Conversely, the source manifest contains 39 versions not present in the current Production ledger.

This is a **migration-history reconciliation blocker**, not proof that Production schema is missing objects or that the 39 source-only migrations should be applied. Migration files may have been renamed, squashed, superseded, applied outside this source snapshot, or otherwise reconciled. The exact historical SQL and schema effects must be recovered before drawing conclusions.

## Required safe investigation

1. Locate the exact SQL for each of the nine Production-only ledger versions in RecruitOS-owned branches, tags, commit history, release artifacts or backups. Record immutable commit/blob IDs.
2. For every source-only version, inspect SQL and dependencies to determine whether it is pending, already represented by a later migration, or belongs to a different deployment lineage.
3. Compare the actual Production schema/catalog with the expected schema produced by a disposable replay. Do not infer schema drift from ledger names alone.
4. Build one authoritative ordered migration chain only after provenance and dependency review. Preserve already-applied Production history; never replay or reconstruct against Production.
5. Keep the blank `RecruitOS-Development` project unchanged until the complete candidate chain passes disposable PostgreSQL replay, rollback and recovery.

## Environment safety note

The Development project `pwgmfghqmujgvofjmyqf` remains `ACTIVE_HEALTHY` with zero applied migrations. Stable Preview still points to the Production Supabase URL, despite having a distinct Preview tenant UUID. No tenant-backed writes or E2E are safe.

## Non-actions

No Production or Development SQL, schema, data, grant or RLS changes were made. No Cloudflare settings, deployments, routes, DNS, secrets, payments or Render configuration were changed. No Actions rerun was triggered.
