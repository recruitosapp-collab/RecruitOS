# RecruitOS Recruiter/Vendor Public List API

Status: implementation draft. The Worker reads these bounded lists through a tenant-scoped database RPC. This is a workspace JSONB compatibility read, not normalized recruiter/vendor profile persistence. The migration is source-only until disposable PostgreSQL replay, rollback and two-tenant staging pass.

## Endpoints

- \`GET /api/v1/recruiters\` — requires \`recruiters:read\` and the active workspace role's Recruiters module.
- \`GET /api/v1/vendors\` — requires \`vendors:read\` and the active workspace role's Vendors module.
- \`GET /api/v1/recruiters/{id}\` — requires \`recruiters:read\` and the active workspace role's Recruiters module.
- \`GET /api/v1/vendors/{id}\` — requires \`vendors:read\` and the active workspace role's Vendors module.

Both endpoints accept:

- \`q\`: up to 120 characters; recruiter search covers ID, recruiter code, status, specialties and target. Vendor search covers ID, vendor code, company name, status, specialty and commission percentage.
- \`status\`: up to 64 characters.
- \`page\`: 1–10,000.
- \`per_page\`: 1–50; maximum offset 500,000.

Unknown and repeated query parameters are rejected by the shared public API parser.

## Data minimization

Recruiter names and vendor contact names are intentionally omitted because the current public scope catalogue has no dedicated recruiter/vendor PII scopes. Vendor email, phone, GSTIN, address, agreement documents and internal notes are also excluded. Vendor company name, vendor code, specialty and commission percentage remain available to the tenant's Vendors read scope. Recruiter code, status, specialties and target remain available to the Recruiters read scope.

The SQL RPC returns an explicit projection rather than full JSONB records. The GIN index is only a coarse tenant-local prefilter; the final per-record full-text predicate searches the allowlisted non-contact fields only. A private contact name cannot make a recruiter/vendor record match \`q\`.

## Persistence boundary

\`recruitos_list_partner_workspace_registry\` reads the configured tenant's \`workspace_stores\` row under a shared lock, validates the full recruiter/vendor ID set and unique tenant codes, then applies filters and pagination in PostgreSQL. It returns only the safe fields above. This reduces Worker payload and avoids loading the full workspace snapshot into Worker memory, but it does not create normalized recruiter/vendor tables or prove normalized ownership constraints.

If the relevant array is missing or malformed, the RPC returns an empty \`projection_ready=false\` marker. Only that marker allows the Worker to use the complete workspace compatibility reader; RPC failures and malformed pages return HTTP 503.

GET /api/v1/recruiters/{id} and GET /api/v1/vendors/{id} now use recruitos_get_partner_workspace_record. The detail RPC accepts only the server-bound tenant ID, resource kind and exact record ID; it locks the tenant and workspace rows, validates the complete ID/code set, and returns one explicit non-contact projection. Only an empty projection_ready=false marker permits the complete same-tenant compatibility snapshot fallback. RPC errors and malformed responses return HTTP 503. This remains a bounded workspace JSONB compatibility read, not normalized recruiter/vendor profile persistence. Other resource detail GET endpoints remain on the complete tenant workspace compatibility snapshot. Normalized recruiter/vendor profile tables, owner/user foreign keys, recruiter assignments, vendor agreements and atomic write/outbox integration remain future work.

## Detail-read implementation (2026-11-28)

- Source migration: 20261128201000_recruitos_partner_registry_detail_read.sql.
- RPC: recruitos_get_partner_workspace_record(uuid,text,text).
- The RPC returns at most one recruiter/vendor row and the same allowlisted fields as the list API; contact names, email, phone, GSTIN, address and notes are not selected.
- The Worker tenant-store supplies the tenant ID from its closure, not from the request. Missing/invalid adapter responses fail closed with 503.
- The compatibility snapshot is read only when the RPC returns the explicit empty incomplete-projection marker.

## Validation

- \`node --test server/partnerRegistryQuery.test.js server/partnerRegistryReadMigration.test.js server/partnerRegistryDetailQuery.test.js server/partnerRegistryDetailMigration.test.js worker-api/partnerDetailTenantStore.test.js worker-api/publicApiRoutes.test.js\`
- Replay \`supabase/migrations/20261128200000_recruitos_partner_workspace_registry_read.sql\` only in a disposable RecruitOS PostgreSQL database.
- Run \`supabase/verification/partner_workspace_registry_read_postflight.sql\`, query-plan checks, rollback and two-tenant signed-in Worker E2E.
- Do not enable Public API flags or create production credentials until these gates pass.
