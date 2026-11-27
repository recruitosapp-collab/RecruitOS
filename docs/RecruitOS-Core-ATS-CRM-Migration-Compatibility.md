# Core ATS/CRM migration compatibility on the PR #115 consolidation head

Status: source overlay created on `codex/core-ats-crm-consolidation-20261127`; no database migration has been applied.

## Baseline and platform prerequisite decision

The branch is based on PR #115 head `d3fff523ef4f3a681fb0dfec975b230d3a94681f` (PR #115 is based on main `b714c7a6840ca05a1760b106e3437d2c2667beba`, 122 commits ahead and 0 behind at inspection).

The consolidated platform baseline is the existing `agencies` + `workspace_stores` model, with `workspace_memberships` and `recruitos_sessions` supplied by the current tenant/session migrations. The core registry SQL uses `public.agencies` and `public.workspace_stores`; it does not require `platform_tenants` or `platform_tenant_memberships`.

The PR #122 source branch also contains a separate `platform_tenants` / `platform_tenant_memberships` platform foundation and vendor invitation/submission migrations. Those platform and vendor migrations are deliberately not imported here: they are not prerequisites for this core registry chain and would introduce a second tenant model beside PR #115's current platform foundation. The integration keeps the current #115 tenancy/session foundation unchanged.

## Selective integration

Ported only the core finance/CRM/requirements migration chain and its read-only validation assets:

1. `20261126230000_recruitos_bank_statement_reconciliation.sql`
2. `20261127001000_recruitos_payment_allocation_ledger.sql`
3. `20261127022000_recruitos_client_registry.sql`
4. `20261127033000_recruitos_agreement_registry.sql`
5. `20261127043000_recruitos_requirement_registry.sql`
6. `20261127044000_recruitos_core_registry_search_path_hardening.sql`

The invoice registry preflight helper and SQL from PR #91 are included as read-only rollout gates. Client, agreement, requirement and payment-allocation preflight/postflight SQL are included. Requirement dollar-quote regression coverage from PR #116 and the 23-function search-path migration contract test from PR #122 are included.

The existing PR #115 candidate submission/pipeline, interview, placement and recruiter-incentive migrations remain in place and were not copied or rewritten. Their current timestamps precede the new CRM/finance chain. Candidate profile registry/read migrations from PRs #100/#106 are intentionally not imported in this P0-1 increment; their FK and consent/ownership reconciliation is the separate P0-3 gate.

## Dependency contract

- Bank statement reconciliation requires the existing `agencies` and `workspace_stores` baseline.
- Payment allocation requires the bank-statement tables/RPC and the same workspace store.
- Client registry composes the payment/collection finance RPC and adds a NOT VALID payment-to-client FK.
- Agreement registry requires the client registry RPC and stable client IDs.
- Requirement registry requires the agreement registry RPC and immutable agreement-version snapshots.
- The final additive hardening migration preflights all 23 function signatures before changing any function configuration, then pins the search path to `pg_catalog, pg_temp`.

No historical migration was rewritten after this overlay was created. PR #116's requirement SQL correction is preserved: the three requirement functions use paired `$$` delimiters, and the bank-statement reconciliation migration has one RPC body with no detached duplicate tail.

## Verification artifacts

- `server/requirementRegistryMigration.test.js`
- `server/coreRegistrySearchPathMigration.test.js`
- `server/invoiceRegistryPreflight.test.js`
- `server/coreAtsCrmConsolidationMigration.test.js`
- Read-only SQL preflight/postflight files under `supabase/verification/`

The focused source contract checks verify migration order, current tenancy prerequisites, no second `platform_tenants` model in the imported core chain, bank-statement RPC uniqueness/delimiters, payment → client → agreement → requirement dependencies, and the 23-function hardening inventory.

## Still unverified / rollout gates

- Run the focused Node tests with `node --test server/coreAtsCrmConsolidationMigration.test.js server/coreRegistrySearchPathMigration.test.js server/requirementRegistryMigration.test.js server/invoiceRegistryPreflight.test.js` in a local checkout.
- Run the read-only invoice, payment-allocation, client, agreement and requirement preflights against a disposable non-production PostgreSQL project before any migration.
- Apply migrations in timestamp order only in that disposable project; run the matching postflights, replay/rollback checks, concurrency tests and two-tenant authorization tests.
- Do not validate `payments_client_fk` until invoice/payment client IDs are reconciled. Do not validate candidate submission/pipeline candidate FKs until PR #100's preflight and backfill are completed.
- Requirements Registry relational read/search/pagination is not yet implemented; PR #98 currently supplies the write-side projection. This remains P0-2.
- Candidate Registry/Profile and Submission/Pipeline FK reconciliation remains P0-3 and must preserve the consent evidence and ownership/conflict rules from PR #61 and its consent dependencies.

## CI and safety

CI is intentionally deferred under the runner-quota hold. All commits in this child branch use `[skip ci]`; no workflow was dispatched, rerun or retried. No migration was applied, no shared/production Supabase or migration ledger was touched, and no production deployment or data mutation occurred.


## Candidate Registry consolidation follow-up (2026-11-27)

PR #128 adds the Requirements Registry read API. Candidate profile work from PRs #100/#106 is being selectively integrated on top of that branch because PR #115 already contains the candidate submission/interview/placement foundations but not the normalized candidate profile registry.

- `20261127060000`: normalized candidate profile and composite submission/pipeline candidate FKs (NOT VALID).
- `20261127065000`: tenant-scoped candidate registry list RPC.
- `20261127070000`: existing Requirements Registry read RPC from PR #128.
- `20261127072000`: pinned pipeline/interview function search paths and atomic candidate+interview / candidate+placement composition wrappers.

Do not merge or apply this child until the parent PR #115 consolidation, PR #125 core CRM chain and PR #128 Requirements read branch are reviewed together. Historical FK validation remains blocked until preflight reports zero orphan references.
