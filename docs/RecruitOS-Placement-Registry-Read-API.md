# RecruitOS Placement Registry Read API

Status: list and detail source implementations are included in Public API follow-up PR #224 (stacked on #222); migrations are not applied.

## Endpoints

- Existing workspace registry: `GET /api/workspace?view=placements`.
- Public integration API: `GET /api/v1/placements` (tenant selected only from the verified API credential; bounded filters are documented in `docs/RecruitOS-Public-API-and-Webhooks.md`).
- Public integration detail API: `GET /api/v1/placements/{id}` (exact placement ID; tenant selected only from the verified API credential; candidate name requires the separate candidate PII scopes and Candidates role/plan permission).

The endpoint is available through the existing workspace route in both the Node compatibility API and Cloudflare Worker workspace handler. It does not add a Render-dependent endpoint or change Worker routing.

## Authorization and tenant boundary

- Requires an authenticated active workspace user.
- Requires the Placements module role permission.
- Enforces the current plan entitlement when billing enforcement is enabled.
- Tenant identity comes only from the server's configured tenant or the Worker tenant-store closure.
- The Node compatibility adapter refuses the existing default-tenant fallback for this read API; an explicit RECRUITOS_TENANT_ID must be configured. The Worker adapter uses the immutable request tenant supplied by the authenticated workspace context.
- The client cannot select a tenant with a query parameter.
- The Supabase RPC checks auth.role() = service_role, pins search_path, and filters every relation by the supplied server-side tenant.
- Database errors return a generic 503; invalid filters return 400; role/plan denials return 403.

## Query contract

Filters: q, status, caseStatus, candidateId, clientId, requirementId, recruiterId, vendorId, dateFrom, dateTo, page, and pageSize.

- Search is bounded to 120 characters.
- IDs are bounded to 128 characters.
- Page size is 1–50; maximum offset is 500,000.
- Dates use strict YYYY-MM-DD calendar validation.
- Status and replacement-case filters use the database enum values.
- Stable order is effective placement date (joining date, otherwise offer date), update timestamp, then placement ID.

## Relational projection and compatibility

The RPC locks the agency and workspace-store row for share. It returns relational placements only when:
1. The workspace placement list has unique, non-empty IDs.
2. The relational tenant placement count matches the workspace count.
3. Every workspace placement has a same-tenant relational row.
4. Every relational row's immutable JSON snapshot exactly matches the corresponding workspace placement.
5. Offer checklist IDs, checklist event IDs and replacement event IDs exactly match their snapshot arrays.
6. Joined/replacement placements have their expected guarantee row.

If any check fails, the RPC returns an explicit empty projection_ready=false marker. The API then pages the complete same-tenant workspace compatibility register; it never merges partial relational and JSON results or silently drops legacy placements.

The relational page reconstructs offer checklist state, checklist history, replacement guarantee state and replacement case history from tenant-matched child tables. Event history is capped at the latest 20 events per placement.

## Detail projection and lifecycle events

`GET /api/v1/placements/{id}` uses the service-role-only `recruitos_get_placement_registry_record(uuid,text,boolean)` RPC. It locates the exact workspace placement ID and reuses the full tenant list reconciliation before returning one allowlisted row. The response includes company/role/relationship IDs, compensation/fee, offer/joining dates, guarantee state, offer checklist and up to 20 metadata-only offer/replacement history events. Candidate name is included only with `candidates:read` + `candidates:pii:read` and current Candidates role/plan permission. Recruiter/vendor names, contact fields, actor IDs/names, replacement reasons, notes and resolution text are excluded. If exact relational projection cannot be proven, the RPC returns only an empty `projection_ready=false` marker; database errors never trigger compatibility fallback.

`20261129060000_recruitos_placement_webhook_outbox.sql` emits `placement.created`, `placement.updated` and `placement.joined` from the normalized placement write transaction. It replaces unattempted generic workspace events or suppresses them when the precise row event already exists, covering both write orderings. Payloads contain safe IDs/status/date/guarantee metadata and changed field names only.
## Migration and verification

Migration: supabase/migrations/20261127073000_recruitos_placement_registry_read_api.sql.

Detail migration: supabase/migrations/20261129050000_recruitos_placement_registry_detail_read.sql.

Transactional webhook migration: supabase/migrations/20261129060000_recruitos_placement_webhook_outbox.sql.

It adds tenant-prefixed requirement/recruiter/vendor ordering indexes, a GIN search index and the service-role-only recruitos_list_placement_registry RPC. The read-only catalog verifier is supabase/verification/placement_registry_read_postflight.sql.

Do not apply this migration to shared/production Supabase. Validate syntax, migration replay/rollback, query plans, concurrent reads/writes and two-tenant isolation in disposable staging first. The migration has not been applied and PostgreSQL runtime verification has not been executed.
