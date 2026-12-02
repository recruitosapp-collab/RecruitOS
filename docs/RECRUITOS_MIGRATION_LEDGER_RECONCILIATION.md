# RecruitOS Migration Ledger Reconciliation

Audit date: 2026-11-30
Repository: `recruitosapp-collab/RecruitOS`
Scope: read-only comparison of canonical source migration filenames with the connected RecruitOS Supabase migration ledger.

## Evidence boundary

- Supabase project `smabksaqfsnycavanyyv` is `ACTIVE_HEALTHY` in `ap-south-1`.
- The connected database reports 11 applied migration ledger entries.
- The canonical source directory contained 41 SQL migration files before the owner-reconciliation filename correction.
- The correction in branch `codex/platform-foundation-migration-ledger-reconcile-20261130` changes only the owner-reconciliation filename from `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` to `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`; its SQL body is preserved.
- This document compares names and versions only. Except for the owner-bootstrap function inspection described below, it does not assert that other source SQL bodies are equivalent to applied database objects.

## Applied ledger versus source

| Applied version | Applied ledger name | Closest source filename | Assessment |
|---|---|---|---|
| `20261118131529` | `recruitos_workspace_store` | `20261118131529_recruitos_workspace_store.sql` | Exact version/name match |
| `20261120093942` | `recruitos_ai_credit_ledger_atomic` | `20261120150000_ai_credit_ledger_atomic.sql` | Name-prefix mismatch and version drift; content comparison required |
| `20261120094115` | `recruitos_ai_credit_rpc_validation` | `20261120152000_ai_credit_rpc_validation.sql` | Name-prefix mismatch and version drift; content comparison required |
| `20261120095807` | `recruitos_tenant_admin_foundation` | `20261120170000_recruitos_tenant_admin_foundation.sql` | Name matches; version drift |
| `20261124092324` | `platform_workspace_controls` | `20261120190000_platform_workspace_controls.sql` | Name matches; version drift |
| `20261124094010` | `recruitos_worker_sessions` | `20261124100000_recruitos_worker_sessions.sql` | Name matches; version drift |
| `20261124115813` | `recruitos_atomic_owner_setup` | `20261124120000_recruitos_atomic_owner_setup.sql` | Name matches; version drift |
| `20261124121244` | `recruitos_atomic_user_updates` | `20261124123000_recruitos_atomic_user_updates.sql` | Name matches; version drift |
| `20261125063529` | `recruitos_cashfree_worker_payments` | No exact basename/version match in the current source listing | Unresolved; inspect applied objects and historical source |
| `20261125063811` | `recruitos_cashfree_worker_payment_fix` | No exact basename/version match in the current source listing | Unresolved; inspect applied objects and historical source |
| `20261130084827` | `recruitos_preview_atomic_owner_setup_rpc_reconcile` | `20261130084827_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql` (renamed in this branch) | Version/name aligned by this source-only correction |

## Owner-bootstrap function verification

A read-only query of `pg_get_functiondef` and function privileges confirmed:

- Signature: `public.recruitos_bootstrap_workspace_owner_with_audit(uuid,jsonb,jsonb,jsonb)`.
- `SECURITY DEFINER` is enabled.
- Function search path is `public, pg_temp`.
- `anon` and `authenticated` cannot execute it.
- `service_role` can execute it.

The live function's normalized behavior corresponds to the source migration. PostgreSQL's deparser formats the stored definition differently from the original file; no byte-for-byte SQL file equivalence is claimed.

## Source-only migrations

The remaining source migration files are not present in the current 11-entry applied ledger. They include Data Migration, owner-membership, OAuth, webhook, subscription, AI-credit, Platform Admin and backup/restore work. They must remain source-only until a genuinely isolated disposable PostgreSQL environment is available and the complete dependency chain is reviewed.

## Safe reconciliation procedure

1. Compare every applied ledger entry with its source SQL and the actual database objects it created.
2. Distinguish a harmless filename/version drift from a missing or materially different migration body.
3. Do not rename or delete historical migrations solely because a similar function/table exists.
4. Prefer a new forward-only reconciliation migration for genuine schema drift; preserve applied migration history.
5. Replay the complete ordered migration set in disposable PostgreSQL and prove backup/restore and rollback before any shared-environment action.
6. Never apply migrations, run `supabase db push`, or change RLS against the shared RecruitOS project during this workstream.

## Current decision

- The duplicate `20261130100000` source prefix is resolved in the review branch.
- The remaining version/name mismatches are documented, not auto-corrected.
- No migration, DDL, DML, RLS or grant change was executed against Supabase.
- New spend: **$0**.


## Automated read-only audit and legacy Cashfree hardening (2026-11-30)

### Repeatable migration ledger audit

- `scripts/audit-migration-ledger.mjs` compares source SQL filenames with the metadata-only snapshot at `scripts/fixtures/recruitos-applied-migration-ledger-2026-11-30.json`.
- `npm run db:migration-audit` reports drift without connecting to Supabase or changing any file/database state.
- `npm run db:migration-audit:strict` fails closed while any applied ledger entry is not an exact version/name source match.
- Snapshot provenance: read-only Supabase migration listing for the RecruitOS project, observed 2026-11-30. Refresh only from a fresh read-only ledger listing; never infer or edit applied history from a similar source filename.

Latest synthetic-directory audit after adding the source-only hardening migration:

| Classification | Count |
|---|---:|
| Exact version and name | 2 |
| Exact name, version drift | 5 |
| Normalized recruitos_ alias, version drift | 2 |
| Applied ledger source not found | 2 |
| Duplicate source versions | 0 |
| Malformed source filenames | 0 |
| Source filenames without a ledger-name match | 33 |

The two unresolved applied entries remain `recruitos_cashfree_worker_payments` and `recruitos_cashfree_worker_payment_fix`. The 40 source version prefixes absent from the ledger include the seven name-matched version drifts; they are not an instruction to apply 40 migrations. Strict mode currently exits 1 intentionally.

### Legacy Cashfree SECURITY DEFINER search_path

Read-only live catalog inspection found two existing service_role-only SECURITY DEFINER functions with `search_path=public`: `recruitos_add_cashfree_pending_payment(uuid,jsonb)` and `recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb)`. `anon` and `authenticated` cannot execute them. The `public` schema denies CREATE to anon, authenticated and service_role; only postgres has CREATE.

Source-only migration `20261130160000_recruitos_legacy_cashfree_search_path_hardening.sql` conditionally changes the function search path to `pg_catalog, public, pg_temp` if each exact legacy signature exists. It is skipped on clean replay when those legacy functions are absent. It changes no function body, grant, row or payment state. The migration is not applied.

### Focused test evidence

- Node.js v22.16.0; synthetic directory fixture with 42 verified migration filenames.
- `node --test server/migrationLedgerAudit.test.js server/cashfreeLegacyFunctionSearchPath.test.js server/migrationVersionUniqueness.test.js`: 11/11 passed.
- `npm run db:migration-audit`: exit 0 with the warnings above.
- `npm run db:migration-audit:strict`: exit 1 as expected while nine applied entries remain non-exact.
- No PostgreSQL parser/replay, full repository npm test, lint or Vite build was run.

## Historical Cashfree source recovery — 2026-12-01

The two applied ledger entries below remain unresolved:

- `20261125063529_recruitos_cashfree_worker_payments`
- `20261125063811_recruitos_cashfree_worker_payment_fix`

Read-only GitHub commit-history queries for the expected paths `supabase/migrations/20261125063529_recruitos_cashfree_worker_payments.sql` and `supabase/migrations/20261125063811_recruitos_cashfree_worker_payment_fix.sql` returned no commits. Directory inspection covered all 13 branches returned by the Cashfree branch search plus selected Worker Billing branches; neither exact historical filename was found.

The closest available later migrations, `20261127210000_recruitos_worker_subscription_cashfree_lifecycle.sql` and `20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql`, create the newer `cashfree_order_intents` and `cashfree_webhook_events` lifecycle and different RPCs. They do not define the two legacy functions `recruitos_add_cashfree_pending_payment` and `recruitos_finalize_cashfree_payment`. They are not equivalent replacements for the missing applied migration source.

Do not fabricate a historical file, rename a later migration to an earlier version, or replay a replacement. Recover the original SQL body from a trustworthy source or prove equivalence against the actual stored function definitions and associated schema before proposing any forward-only reconciliation. No database changes were made during this search.

## Read-only RLS/grants/function postflight — 2026-12-01

Repeatable catalog-only query: [`scripts/platform-foundation-postflight.sql`](../scripts/platform-foundation-postflight.sql). Usage and limitations: [`docs/RECRUITOS_PLATFORM_DATABASE_POSTFLIGHT.md`](RECRUITOS_PLATFORM_DATABASE_POSTFLIGHT.md).

The exact query ran read-only against the shared RecruitOS project and returned 8 public tables, 6 SECURITY DEFINER functions and 3 roles. All eight tables have RLS enabled, zero policies and FORCE RLS disabled. The checked direct SELECT/INSERT/UPDATE privileges are false for anon/authenticated; service_role has BYPASSRLS=true. Two legacy Cashfree SECURITY DEFINER functions still use `search_path=public`; the source-only hardening migration is not applied. This is a diagnostic snapshot, not tenant-isolation proof.


## Live legacy Cashfree function fingerprints — read-only (2026-12-01)

A fresh SELECT-only PostgreSQL catalog query confirmed both functions referenced by the two unresolved applied migration-ledger entries still exist in the live RecruitOS database.

| Function signature | Current definition MD5 | SECURITY DEFINER | search_path | anon/authenticated EXECUTE | service_role EXECUTE |
|---|---|---|---|---|---|
| recruitos_add_cashfree_pending_payment(uuid,jsonb) | a7d39300ca9b465edc941f32792d5213 | true | public | denied | granted |
| recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb) | a64a0bc2f106ffdb48712ba652121f51 | true | public | denied | granted |

These hashes fingerprint the current live function definitions only. They do not prove the exact historical migration bodies, ordering, grants or other DDL that originally created the functions. Do not use them as a substitute for recovering the original SQL files. The source-only conditional search_path hardening migration remains unapplied.

No function definition, grant, row or migration ledger entry was changed.


## Read-only Cashfree legacy object inventory — 2026-12-02

A fresh catalog-only query searched non-system schemas for Cashfree-named relations, constraints, indexes, triggers and policies, and inspected the two exact legacy function definitions. The query returned only the two functions below; it found no non-system relation, constraint, index, trigger or policy whose object name contains `cashfree`. This name-based inventory does not assert that the functions' underlying shared storage objects were created by those missing migrations.

| Function | Return/language | Current `pg_get_functiondef` MD5 | SECURITY DEFINER | Current search path |
|---|---|---|---:|---|
| `public.recruitos_add_cashfree_pending_payment(uuid,jsonb)` | `jsonb / plpgsql` | `a7d39300ca9b465edc941f32792d5213` | true | `public` |
| `public.recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb)` | `jsonb / plpgsql` | `a64a0bc2f106ffdb48712ba652121f51` | true | `public` |

Both deny EXECUTE to `anon` and `authenticated`, and grant EXECUTE to `service_role`.

The deparsed function bodies show the same underlying storage contract:

- Both operate on `public.workspace_stores` with the exact tenant predicate `tenant_id = p_tenant_id` and `store_key = 'settings'`.
- Both lock the settings row with `FOR UPDATE`.
- `recruitos_add_cashfree_pending_payment` inserts an empty settings row if absent, validates a pending order payload, deduplicates by `orderId`, and appends the pending payment to `billing.pendingPayments`.
- `recruitos_finalize_cashfree_payment` validates the order/payment/subscription/invoice payload, updates the matching pending payment to paid, and updates the JSONB subscription, plan and invoice projections in the same settings document.
- The deparsed bodies reference `public.workspace_stores` plus PostgreSQL JSONB functions; no other application table is named in either current body.

This narrows the live-object evidence for the two missing migration entries but still does **not** recover their original migration SQL. The original files may also have included grants, helper functions, comments or other DDL not inferable from the current function definitions. Do not recreate the historical migrations from these function bodies or hashes. Keep both applied ledger entries unresolved until the original SQL or a complete independently verified migration artifact is recovered.

The query used PostgreSQL catalogs and `pg_get_functiondef` only. It did not read workspace rows, payment records, customer data or secrets, and it performed no writes, migration, grant or function changes.


## Fresh applied-ledger snapshot — 2026-12-02

A new read-only Supabase `list_migrations` call on 2026-12-02 returned the same 11 version/name pairs as the previous 2026-11-30 snapshot. The metadata-only fixture has been refreshed to:

`scripts/fixtures/recruitos-applied-migration-ledger-2026-12-02.json`

The audit script now reads this dated snapshot. The previous 2026-11-30 fixture is retained as historical evidence and is no longer the default audit input.

The refreshed snapshot preserves all 11 observed entries, including the two applied-but-source-unresolved Cashfree migrations:

- `20261125063529 recruitos_cashfree_worker_payments`
- `20261125063811 recruitos_cashfree_worker_payment_fix`

This refresh changes only checked-in metadata. It does not alter migration SQL, the Supabase migration ledger, schema, data, grants or RLS. Strict audit remains expected to report unresolved historical source drift.
