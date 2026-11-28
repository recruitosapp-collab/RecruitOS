# RecruitOS Interview Registry Read API

## Endpoint

`GET /api/workspace?view=interviews`

The endpoint is implemented in both the Node compatibility API and Cloudflare Worker workspace API. New product work must use the Worker-native path; the Render proxy remains a release fallback only while route parity and staging gates are incomplete.

## Authorization and tenant boundary

- Requires an authenticated durable session.
- Requires the actor's `Interviews` module permission and the current plan entitlement when plan enforcement is enabled.
- Tenant ID is taken only from the server configuration (Node cloud adapter) or the immutable request-tenant closure (Worker tenant store). No query/header tenant override is accepted.
- Worker database reads use the service-role-only `recruitos_list_interview_registry` RPC. Direct table grants remain revoked; the RPC pins `search_path = pg_catalog, pg_temp`.
- Database errors return a generic 503 code; database details are not exposed.
- If the relational projection is incomplete, the API serves a bounded compatibility page from the same tenant's workspace store. It never returns a partial relational page.

## Query parameters

| Parameter | Contract |
| --- | --- |
| `q` | Optional full-text search, maximum 120 characters |
| `status` | Scheduled, Awaiting Feedback, Completed, Cancelled |
| `outcome` | Positive, Hold, Negative, Reschedule |
| `type` | Video, Phone, In-person |
| `candidateId` | Exact workspace candidate record ID, maximum 128 characters |
| `requirementId` | Exact workspace requirement record ID, maximum 128 characters |
| `interviewer` | Exact normalized interviewer label, maximum 120 characters |
| `dateFrom`, `dateTo` | Inclusive real calendar dates in YYYY-MM-DD |
| `page` | 1–10,000 |
| `pageSize` | 1–50, default 25 |

The maximum offset is 500,000. Date ranges must be ordered. Invalid filters return 400 before persistence is called.

## Response

Returns `rows`, `total`, `page`, `pageSize`, `projectionReady` and `source`. Each row contains the interview's candidate/requirement/client snapshots, local and UTC schedule, type, interviewer, status/outcome, feedback, follow-up, actor stamps and the latest 20 immutable history events.

Relational rows are returned only when the full workspace interview ID set exactly equals the tenant's relational interview ID set. Duplicate, missing or orphan IDs force compatibility fallback.

## Persistence and indexes

Migration: `20261127072000_recruitos_interview_registry_read_api.sql`

- Adds tenant-prefixed schedule-order, local-date, type, requirement and GIN full-text indexes.
- Locks the tenant and workspace row for a consistent projection check.
- Filters every query by `tenant_id = p_tenant_id`.
- Uses deterministic `start_at_utc DESC NULLS LAST, interview_id ASC` ordering.
- Returns at most 50 rows and at most 20 history events per row.
- Grants RPC execution only to `service_role`; application roles receive no direct table access.

## Browser UI integration — 2026-11-28

`src/interviewRegistryApi.js` builds same-origin, `credentials: 'same-origin' requests and validates page metadata, duplicate IDs, relational event history and compatibility defaults. `src/Interviews.jsx` uses it only when `VITE_INTERVIEW_REGISTRY_SERVER_PAGINATION=true`; the flag is absent/default-off in normal builds.

The register supports search, status, outcome, interview type, candidate, requirement, exact interviewer and inclusive date filters. Filter changes reset page one; the browser uses 25 rows by default and the API's maximum of 50. Loading, retry and safe unavailable states are explicit. A 503 never falls back to the workspace snapshot. Do not enable the browser flag in staging until the Worker bindings are set to `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED=true` and `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`; a missed native route must return 501 rather than proxy to Render.

The existing schedule/edit form still writes through the atomic `PUT /api/workspace` recruitment workflow. Server rows are editable only when the matching full workspace snapshot record is present, preserving the complete history instead of resubmitting the read API's latest-20-event projection. After a write, users explicitly refresh the server register after the workspace save completes. This is a gated UI integration, not evidence of staging or production cutover.

## Validation

Focused command (not executed during this change):

```sh
node --test server/interviewRegistryRead.test.js worker-api/workspaceRoutes.test.js
```

Read-only database postflight (run only against a disposable non-production database after ordered migration replay):

```sh
psql "$DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/verification/interview_registry_read_postflight.sql
```

The full Node suite, PostgreSQL parser/runtime, migration replay/rollback, query plans, two-tenant isolation, concurrency and signed-in Worker E2E remain unverified. The migration has not been applied to any shared or production database.
