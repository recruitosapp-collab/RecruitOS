# RecruitOS Requirement Registry Persistence

## Scope
Adds a normalized tenant-scoped write-side projection for client requirements. Workspace JSON remains the compatibility read model; authenticated list reads are not cut over in this increment.

## Data and transaction contract
- requirements stores stable requirement/client identity, optional immutable agreement-version linkage, hiring criteria, assignment snapshots, salary in minor units, due/TAT dates and server audit attribution.
- requirement_events is append-only and records create, edit and status-transition snapshots with actor, timestamp and changed fields.
- Composite foreign keys require the client and captured agreement version to belong to the same tenant.
- Requirement ID/code, client mapping, agreement mapping/version/terms, client-name snapshot and creator attribution are immutable. Close/cancel rather than delete.
- Filled, Closed and Cancelled are terminal. Server validation and database triggers enforce the same status transition allowlist. Candidate-stage changes can advance the aggregate requirement status but cannot downgrade it; holds and terminal states remain unchanged.
- The requirement RPC composes the agreement registry RPC, which composes client and collection-finance persistence. Nested functions share one transaction.

## Rollout
1. Review the parent agreement/client PR chain in order.
2. Run supabase/verification/requirement_registry_preflight.sql in a disposable non-production database.
3. Reconcile missing Client IDs, duplicate codes and unversioned agreement links. Never infer identity from company names.
4. Apply 20261127043000_recruitos_requirement_registry.sql only in that disposable environment.
5. Run supabase/verification/requirement_registry_postflight.sql and reconcile count mismatches.
6. Test rollback, concurrent edits, status races, cross-tenant isolation and idempotent replay.

## Release gates
- Migration is not applied by this PR.
- Requirement reads remain on the workspace snapshot; relational search/pagination and read-side cutover remain.
- Recruiter/account-manager IDs remain workspace references until a normalized recruiter mapping exists.
- Candidate submission foreign keys must be reconciled with this requirement table in a follow-up.
- Legacy requirements missing stable Client IDs or agreement version snapshots block projection and need manual mapping.
- Full Node tests, Vite build, oxlint, PostgreSQL runtime/concurrency tests and signed-in E2E remain pending under the CI hold.
- All commits use [skip ci]. No workflow was dispatched, rerun or retried. No production database/data/deployment, secrets, Cloudflare routing, tenant-auth, AI provider/credit logic or Recruzant AI repository was touched.


## SECURITY DEFINER search-path boundary
The requirement row guard and registry RPC pin their execution path to `pg_catalog, pg_temp`; the event mutation guard uses the same fixed path. Application tables and the `auth.role()` check are schema-qualified, so an object added to `public` cannot shadow a name used by these functions. The read-only postflight reports the RPC's SECURITY DEFINER flag and verifies the pinned configuration on all three functions.


## Migration syntax integrity follow-up (2026-11-27)

The pinned-search-path follow-up must retain PostgreSQL's empty-tag dollar-quote delimiter ($$) on every PL/pgSQL function body. This follow-up restores the opening $$ delimiter on recruitos_guard_requirement_row and recruitos_record_requirement_registry; the previous single-dollar opening tokens were invalid SQL and prevented the migration from parsing. A regression test now checks every function header, rejects single-dollar AS $ tokens, and verifies paired $$ delimiters. This is source-level validation only; PostgreSQL parsing and migration execution remain release gates.
