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
