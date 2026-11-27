# Core Registry Search-Path Hardening

Status: additive migration and source-contract tests; PostgreSQL execution remains a release gate.

## Scope

This follow-up covers the full relational dependency path used by the Client CRM and Requirements Registry:

1. Bank statement reconciliation
2. Payment allocation / collection finance
3. Client registry
4. Agreement registry
5. Requirement registry

It is a child of the requirement migration correction in PR #116. It does not edit or replace any historical migration.

## Finding

The requirement registry functions in PR #109/#116 already pin their execution path to `pg_catalog, pg_temp`. The parent chain still contained functions created with `search_path = pg_catalog, public` or `pg_catalog, public, pg_temp`, including SECURITY DEFINER entry points:

- `recruitos_record_bank_statement_reconciliation`
- `recruitos_record_bank_statement_event_payment_link`
- `recruitos_record_collection_finance`
- `recruitos_record_client_registry`
- `recruitos_record_agreement_registry`

The client/agreement trigger guards and payment/bank-statement trigger helpers also used `public` in their configured paths. Their application relations and the `auth.role()` checks are explicitly schema-qualified, so the writable `public` schema is not required for name resolution.

## Additional parent migration blocker found and corrected

The bank-statement migration `20261126230000_recruitos_bank_statement_reconciliation.sql` contained a complete reconciliation RPC ending at line 539, followed by a detached duplicate tail beginning with `or v_imported_at is null` after the RPC grants/comments. That orphaned SQL was outside any function body and left an unmatched `$;`, so the migration could not parse. The child branch removes only that duplicated trailing fragment from the still-unapplied draft migration source. A regression test now requires exactly one reconciliation RPC/grant/revoke set, eight balanced `$` tokens for its four function bodies, and no detached tail.

No database migration ledger or shared/production database was changed. If any separate environment has already recorded this migration as applied, do not rewrite that environment's migration history; verify its ledger and use a separately reviewed repair plan there.

## Implementation

Migration `20261127044000_recruitos_core_registry_search_path_hardening.sql`:

- Checks that all 23 functions in the ordered dependency chain exist before altering any of them.
- Fails with SQLSTATE `55000` and a bounded list of missing function signatures when a parent migration is absent.
- Uses only `ALTER FUNCTION ... SET search_path = pg_catalog, pg_temp`.
- Does not create/drop tables, rewrite earlier migrations, change grants, or mutate business rows.

The read-only postflight reports function existence, SECURITY DEFINER status, configured function settings and whether the pinned path is present. The Node source-contract test checks parent migration dollar-quote pairing, function inventory, preflight completeness, all 23 ALTER statements and additive-only scope.

## Required migration order

| Timestamp | Dependency |
|---|---|
| `20261126230000` | Bank statement reconciliation |
| `20261127001000` | Payment allocation / collection finance |
| `20261127022000` | Client registry |
| `20261127033000` | Agreement registry |
| `20261127043000` | Requirement registry |
| `20261127044000` | This search-path hardening follow-up |

The payment-allocation migration itself requires the bank-statement reconciliation RPC. The client migration requires the collection-finance RPC. Agreement requires the client RPC, and requirement requires the agreement RPC.

## Consolidation / release blocker

PR #115 is a separate main-based consolidation branch (base `b714c7a6840ca05a1760b106e3437d2c2667beba`, head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`, 122 commits ahead / 0 behind at inspection). Its current migration directory contains the candidate-pipeline, interview, placement, recruiter-incentive and Worker-session migrations, but not the bank-statement, payment-allocation, client, agreement, requirement, candidate-profile or candidate-read migrations in this chain.

PR #116 remains stacked on PR #109, which is stacked on #98 -> #96 -> #92 -> #91 (with PR #91 based on the finance-approval branch). The live compare showed this stack is not based on PR #115: #116 is divergent from both current `main` and PR #115. Do not merge the stack directly. Reconcile the finance prerequisites and the five registry migrations onto the #115 consolidation head, then resolve the overlapping roadmap/schema/UI-blueprint edits and validate the combined migration order.

## Verification and safety

- Source-level checks only; no CI/workflow was dispatched, rerun or retried.
- No migration was applied to shared or production Supabase.
- Disposable PostgreSQL parser, migration/replay/rollback, concurrency and two-tenant authorization tests remain required.
- No production deployment or data mutation is included.
