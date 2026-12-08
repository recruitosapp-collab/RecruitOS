# Production Migration Source Recovery — Partial Exact-Blob Reconciliation

Date: 2026-12-08
Repository: `recruitosapp-collab/RecruitOS`
Scope: read-only Production ledger reconciliation; no SQL execution.

## Evidence baseline

- Canonical integration branch: `codex/recruitos-clean-consolidation-20261129`, HEAD `cd1b014badfa050fdf91e8ed2acec613d41e069b`.
- Pinned source manifest: `docs/RECRUITOS_MIGRATION_SOURCE_MANIFEST.md`, source commit `2c1660cfe0726cba198129cee6e5a4ffc46f3ed6`, source tree `336e744dc302f581a7404425795d3c98064cc36a`.
- Current Production ledger was freshly read from RecruitOS Supabase project `smabksaqfsnycavanyyv`; it contains 11 versions.
- Current Development project `pwgmfghqmujgvofjmyqf` remains ACTIVE_HEALTHY with zero migrations.
- Historical branch inspected: `codex/ai-credit-ledger-fail-closed-20261127`, commit `4dab20f1e48ce8e783a76246e1bb6eae2e7665f3`.

## Seven Production-only ledger entries now have exact source-blob matches

For each row below, the Production ledger version and migration name were read from the live migration list. The historical branch file was fetched and its Git blob SHA compared with the same path on the pinned Phase 0 review branch. All seven pairs are byte-identical (the historical and current source Git blob IDs match exactly).

| Production ledger version | Production ledger name | Exact source file path | Verified Git blob SHA | Result |
|---|---|---|---|---|
| `20261120093942` | `recruitos_ai_credit_ledger_atomic` | `supabase/migrations/20261120150000_ai_credit_ledger_atomic.sql` | `4b65bacaf82770742cfd3469a5161b9083375bf8` | Exact bytes |
| `20261120094115` | `recruitos_ai_credit_rpc_validation` | `supabase/migrations/20261120152000_ai_credit_rpc_validation.sql` | `4e420b70300c517c98e1b19a8dd97993bfe55173` | Exact bytes |
| `20261120095807` | `recruitos_tenant_admin_foundation` | `supabase/migrations/20261120170000_recruitos_tenant_admin_foundation.sql` | `aa881e1406a43ccae2f1b7b7a50666872a54e4d8` | Exact bytes |
| `20261124092324` | `platform_workspace_controls` | `supabase/migrations/20261120190000_platform_workspace_controls.sql` | `b79c0c6265c4dda64aaea8756977e9040fad349a` | Exact bytes |
| `20261124094010` | `recruitos_worker_sessions` | `supabase/migrations/20261124100000_recruitos_worker_sessions.sql` | `4d2c70f4d3ba3d12f328e9900ad6c5aa61d0ff77` | Exact bytes |
| `20261124115813` | `recruitos_atomic_owner_setup` | `supabase/migrations/20261124120000_recruitos_atomic_owner_setup.sql` | `6ee22d6985a2b1a46d43fdd78c21052d39e26cc0` | Exact bytes |
| `20261124121244` | `recruitos_atomic_user_updates` | `supabase/migrations/20261124123000_recruitos_atomic_user_updates.sql` | `9082f62f454cc3e8333030cb1fc0bb6269cf9b99` | Exact bytes |

### Interpretation and limitation

- Seven of the nine Production-only versions now have source SQL whose filename suffix matches the live Production migration name and whose exact Git blob is present in both the historical branch and the pinned Phase 0 source branch.
- The source filename version prefixes differ from the Production ledger versions. This is evidence of version renumbering/reconciliation, not permission to replay these files. Their SQL is already represented in the live Production history; applying the source-prefixed copies to Production or Development could repeat DDL/RPC changes.
- Blob identity proves exact source-byte identity between the two Git refs. It does not by itself prove the historical deployment commit, application order, schema effects, or whether later migrations superseded any objects.

## Two Production-only Cashfree entries remain unresolved

| Production ledger version | Production ledger name | Current source status |
|---|---|---|
| `20261125063529` | `recruitos_cashfree_worker_payments` | No exact same-name SQL/blob source found in the inspected historical branch or pinned 41-file manifest |
| `20261125063811` | `recruitos_cashfree_worker_payment_fix` | No exact same-name SQL/blob source found in the inspected historical branch or pinned 41-file manifest |

The pinned source chain contains later Cashfree-related migrations, including `20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql` and `20261129198000_recruitos_cashfree_ai_credit_topups.sql`. They are not treated as replacements for the two ledger entries without SQL-body and dependency proof.

## Remaining reconciliation

- Production applied: 11 versions.
- Source versions represented in the current pinned 41-file manifest: 2 exact version-prefix matches.
- Production-only versions with exact same-name/source-blob mapping: 7.
- Production-only versions still without a recovered exact source: 2.
- Source-only versions: 39; these still require dependency/supersession analysis.

This narrows the provenance gap but does not establish a single replayable authoritative chain.

## Required next steps

1. Search RecruitOS-owned historical refs, tags, PR commits and release artifacts for the two exact Cashfree migration bodies and immutable blob IDs.
2. Inspect all nine mapped/recovered SQL bodies and dependencies, especially whether later source migrations supersede their effects.
3. Build a disposable PostgreSQL environment and validate the complete candidate chain with replay, rollback and recovery. No disposable PostgreSQL runtime was available during this audit.
4. Keep Development blank until that evidence is reviewed.
5. Keep Stable Preview tenant-backed routes blocked while it shares the Production Supabase project.

## Safety record

- No Production or Development SQL, schema, grant, RLS or data writes.
- No Cloudflare Worker settings, deployments, routes, DNS or traffic changes.
- No secret values read or recorded.
- No payments/refunds or paid resources.
- No GitHub Actions reruns.
- No PR merged/closed and no branch deleted.
- Render remains preserved.
