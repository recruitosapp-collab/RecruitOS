# RecruitOS Finance Registry Detail Read API

Status: source implementation included in the Public API follow-up. The migration is not applied.

## Endpoints
- `GET /api/v1/invoices/{id}`
- `GET /api/v1/collections/{id}`

Tenant identity comes only from the verified Bearer credential and Worker-owned tenant-store closure. The path ID is an exact workspace record ID; invoice numbers are not accepted as aliases.

## Invoice projection
Returns invoice ID/number, client and agreement IDs, issue/due dates, currency, subtotal/tax/TDS/total/balance, status, line-item count, adjustment count and creation/update timestamps. It excludes client names, GSTIN, billing addresses, candidate names/IDs, line-item descriptions, adjustment reasons, document asset IDs and internal notes.

## Collection projection
Returns collection ID, invoice/client IDs, payment reference, received amount, currency, payment method, status, received timestamp, follow-up owner ID/date and creation/update timestamps. It excludes owner names, follow-up notes, client/contact data and receipt document keys.

## Persistence and failure behavior
The service-role-only `recruitos_get_finance_workspace_record(uuid,text,text)` RPC locks the agency and workspace row, validates unique record IDs (and unique invoice numbers for invoices), then constructs one scalar allowlisted projection. The Worker never receives the full workspace JSON payload for these detail requests.

This is a bounded read over the existing `workspace_stores` JSONB compatibility source. It does not create normalized `invoices`, `invoice_items`, `invoice_adjustments` or `collection_followups` tables. The normalized `payments` ledger remains separate.

A reconciled missing ID returns 404. Database errors, malformed projections, mismatched IDs and an explicit incomplete marker return 503; finance detail routes do not fall back to a full workspace read.

## Migration and verification
- Migration: `supabase/migrations/20261129090000_recruitos_finance_registry_detail_read.sql`.
- Read-only preflight: `supabase/verification/finance_registry_detail_preflight.sql`.
- Read-only postflight: `supabase/verification/finance_registry_detail_postflight.sql`.
- Disposable-staging-only rollback: `supabase/verification/finance_registry_detail_rollback.sql`.

Apply and roll back only in disposable PostgreSQL/Supabase staging. Verify service-role-only execution, exact tenant isolation and malformed-projection behavior before enabling any integration flag. No shared or production migration is part of this increment.
