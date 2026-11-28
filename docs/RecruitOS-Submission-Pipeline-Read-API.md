# RecruitOS Submission/Pipeline Public Read API

Status: implementation draft. The migration and Worker adapter are source-only until disposable PostgreSQL replay and signed-in two-tenant staging pass.

## Endpoint

`GET /api/v1/submissions`

Required credential scope: `submissions:read`.

The credential's active workspace role must also include the Candidates module. Tenant identity is derived only from the authenticated credential; request tenant selectors are rejected.

## Filters

- `status`: one of Submitted, Screening, Shortlisted, Interview, Offer, Offered, Placed, Rejected, Withdrawn, Selected or Joined.
- `client_id`
- `requirement_id`
- `candidate_id`
- `recruiter_id`
- `vendor_id`
- `page`: 1–10,000.
- `per_page`: 1–50; maximum offset 500,000.

Repeated and unknown query parameters are rejected by the common Public API parser. Free-text submission search is intentionally not exposed: older compatibility indexes can include candidate names and contact-bearing fields. Use stable relationship IDs for filtering. Candidate names are omitted unless the separate `candidates:pii:read` scope is present; the normalized relational response never returns candidate names.

## Persistence and reconciliation

The source migration `20261128190000_recruitos_submission_registry_read_api.sql` adds tenant-prefixed filter/order indexes and the service-role-only RPC `recruitos_list_submission_registry`.

The RPC:

- Requires the configured tenant UUID and validates every filter and pagination bound.
- Locks the agency and workspace snapshot with shared locks while building the page.
- Reads either the top-level `workspace.submissions` array or the legacy candidate-nested submission arrays, matching the existing Worker compatibility reader.
- Compares the complete snapshot submission ID set and persisted candidate, requirement, client, recruiter, vendor, source, stage, notes, timestamps, actor metadata, version and server-created fields with the tenant relational projection.
- Returns only an empty `projection_ready=false` marker while the projection is incomplete or inconsistent.
- Returns a bounded deterministic page ordered by `updated_at DESC NULLS LAST, submission_id ASC` only after exact reconciliation.
- Projects stable IDs and lifecycle metadata only; it never returns candidate names, contact data or interview feedback.

The Worker uses the complete compatibility register only for the explicit empty incomplete-projection marker. RPC errors, missing adapters, malformed pages or a partial marker return HTTP 503; partial relational data is never served.

## Migration dependency and release checks

Prerequisites include the tenant/workspace foundation, `20261126140000_recruitos_candidate_pipeline_atomic.sql`, and candidate profile/pipeline persistence migrations. The migration is source-only and has not been applied.

Before enabling the Public API flag:

1. Replay the complete prerequisite chain and this migration in a disposable PostgreSQL branch.
2. Run the read-only `supabase/verification/submission_registry_read_postflight.sql`.
3. Verify query plans for every filter index and deterministic pagination.
4. Test stale/missing/duplicate snapshot IDs and field mismatches; all must return the explicit empty marker.
5. Test two tenants with identical submission IDs and prove no cross-tenant rows are returned.
6. Run signed-in Worker E2E for scope, role, plan, rate-limit, Preview/production isolation and PII projection.
7. Run the full Node test suite, build and lint.

No production migration, API key, webhook secret, deployment or Render change is part of this source increment.
