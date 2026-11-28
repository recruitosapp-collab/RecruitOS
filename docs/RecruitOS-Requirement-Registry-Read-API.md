# RecruitOS Requirements Registry Read API

## Scope

Adds a bounded, tenant-scoped list/read endpoint over the normalized `requirements` projection created by `20261127043000_recruitos_requirement_registry.sql`. The existing workspace JSON register remains the compatibility source until the relational and compatibility ID sets match exactly.

## API contract

`GET /api/workspace?view=requirements`

Supported query parameters:

- `q`: full-text search, maximum 120 characters.
- `status`: Active, Open, In Progress, Candidates Submitted, Interview, Offer, On Hold, Filled, Closed or Cancelled.
- `priority`: High, Medium or Low.
- `clientId`, `recruiterId`, `accountManagerId`: stable workspace record IDs, maximum 128 characters each.
- `dueFrom`, `dueTo`: inclusive ISO calendar dates (`YYYY-MM-DD`).
- `page`: 1–10,000; `pageSize`: 1–50 (default 25); maximum offset 500,000.

The response contains `rows`, `total`, `page`, `pageSize`, `projectionReady` and `source`. List rows include stable requirement/client/agreement IDs, role/status/priority, skills, experience and salary minor-unit values, recruiter/account-manager attribution, TAT/due date and tenant-scoped submission/interview counts. Full job descriptions and immutable agreement terms are not copied into the list payload.

## Authorization and tenant boundary

- Node and Worker routes authenticate the session first.
- The actor must have read access to the Requirements module; when plan enforcement is enabled, the Requirements entitlement must also be enabled.
- The browser cannot supply a tenant identifier. Node uses its configured tenant; the Worker repository uses the tenant closure resolved for that request.
- The database RPC is SECURITY DEFINER, checks `auth.role() = service_role`, uses `search_path = pg_catalog, pg_temp`, and is executable only by `service_role`.
- All data predicates include the request-scoped tenant ID. A tenant row `FOR SHARE` lock coordinates a single page read with requirement writers that lock the same agency row `FOR UPDATE`.

## Search, filters and pagination

The migration adds a GIN full-text index across requirement ID/code, title, client snapshot, location, description, recruiter/account-manager snapshots and skills. Tenant-prefixed B-tree indexes support status, priority, client, recruiter, account-manager, due-date and default ordering filters. Interview requirement counts receive a tenant/requirement index; candidate submission counts use the existing tenant/requirement/stage index.

Rows are ordered deterministically by `updated_at DESC NULLS LAST, requirement_id ASC`; the unique requirement ID is the tie-breaker. Page size and offset are validated both in the API parser and in SQL. Search and filters are applied before count and page selection.

## Legacy compatibility and errors

The RPC compares the complete requirement ID set in `workspace_stores.payload.requirements` with the relational `requirements` rows. If either side contains an unmatched or missing ID, it returns an explicit `projection_ready=false` marker with no partial rows. The API then returns a bounded page from the complete workspace compatibility register. Duplicate or missing legacy IDs fail closed instead of silently dropping records.

- `401`: session is missing or invalid.
- `403`: Requirements module permission or plan entitlement is missing.
- `400`: filter, date, ID or pagination input is invalid.
- `503 REQUIREMENT_REGISTRY_READ_UNAVAILABLE`: read migration/RPC or storage is unavailable; database details are not returned.

The read RPC does not mutate workspace, requirement or audit records. Requirement writes continue to use the existing append-only `requirement_events` ledger and server-attributed write path.

## Rollout and validation

1. Review PR #125 and the parent migration order: bank statement reconciliation → payment allocation → client registry → agreement registry → requirement registry → core registry search-path hardening.
2. In a disposable non-production PostgreSQL/Supabase project only, run `requirement_registry_preflight.sql` and the existing parent preflights.
3. Apply the parent migrations in order, then `20261127070000_recruitos_requirement_registry_read_api.sql`.
4. Run `supabase/verification/requirement_registry_read_postflight.sql`; verify the function exists, is SECURITY DEFINER with the pinned path, grants only service_role, and all nine read indexes exist.
5. Run focused tests:

   `node --test server/requirementRegistryQuery.test.js server/requirementRegistryReadMigration.test.js server/requirementRegistryReadIntegration.test.js worker-api/requirementRegistryReadRoute.test.js`

6. Verify two-tenant isolation, role denial, plan denial, complete/incomplete projection fallback, cross-tenant ID filters, concurrent requirement writes and stable tie ordering before enabling relational reads.

## Explicit limitations

- The read migration is source-only and has not been applied to any database.
- No disposable PostgreSQL/Supabase environment was used or verified in this run; do not use the shared/live RecruitOS project for validation.
- PostgreSQL parser/runtime, query plans, RLS/grant runtime, concurrency and signed-in multi-tenant E2E remain unverified.
- The requirements UI has not yet been switched to this endpoint; the API and compatibility behavior are implemented first.
- Candidate Profile/Registry and Submission/Pipeline FK reconciliation remains P0-3. Existing consent, duplicate/conflict and ownership protections in PRs #61/#70/#100/#106 must be preserved.
- This increment does not change Cloudflare routing/session foundations, AI provider/credit logic, production infrastructure or migration history.
- All commits use `[skip ci]`; CI is intentionally deferred. No workflow was dispatched, rerun or retried.


## Public API v1 detail read (2026-11-28)

The additive source migration `20261128220000_recruitos_requirement_registry_detail_read.sql` adds `recruitos_get_requirement_registry_record(uuid,text)`. The Worker tenant-store binds the tenant from its configured closure and accepts only the requested requirement ID. The RPC locks the agency and workspace snapshot, reconciles the complete requirement ID set and exact source snapshots/key normalized columns, and returns at most one record. The public detail includes job description, billing terms, salary minor-unit values, tenant-scoped submission/interview counts and up to 50 recent requirement history events containing only event ID/type, from/to status, changed field names and timestamp. Actor IDs and event snapshots are excluded. Only an explicit empty incomplete-projection marker permits the complete same-tenant compatibility fallback; RPC errors and malformed envelopes return 503 without fallback. The migration is source-only and unapplied. Disposable PostgreSQL replay/rollback, query-plan, concurrency and signed-in two-tenant Worker staging remain release gates.
