# RecruitOS Finance Registry Detail Read API

Status: normalized invoice and collection-follow-up persistence is implemented in source; migration is not applied to any database.

## Endpoints

- \`GET /api/v1/invoices/{id}\`
- \`GET /api/v1/collections/{id}\`
- \`GET /api/v1/invoices\`
- \`GET /api/v1/collections\`

Tenant identity comes only from the verified Bearer credential and Worker-owned tenant-store closure. Path IDs are exact tenant-local record IDs; invoice numbers are not accepted as aliases.

## Invoice projection

The normalized invoice registry returns invoice ID/number, client and agreement IDs, issue/due dates, currency, subtotal/tax/TDS/total/balance/creditBalance, status, line-item count, adjustment count and timestamps. It excludes client names, GSTIN, billing addresses, candidate names/IDs, line-item descriptions, adjustment reasons, document asset IDs and internal notes.

Balance is calculated from the base invoice total, issued debit/credit notes and active payment allocations. `creditBalance` reflects an issued credit-note amount beyond the invoice gross, matching the Finance UI calculation. Voided payments do not reduce the outstanding balance; an issued credit note may leave a credit balance even when the outstanding balance is zero.

## Collection projection

Collection list/detail reads use the immutable \`payments\` and \`payment_allocations\` ledger joined to \`collection_followups\`. The public projection contains receipt ID, invoice ID when exactly one invoice is allocated, client ID, payment reference, amount, currency, payment method, collection status, received date, follow-up owner ID/date and timestamps. Split payments remain a single receipt; invoice filters resolve through all allocations. Owner names, follow-up notes, client/contact data and receipt document keys are not exposed.

Voided receipts are represented with status \`Voided\` and can be filtered explicitly.

## Persistence and failure behavior

Migration \`20261129110000_recruitos_normalized_invoice_collection_registry.sql\` creates tenant-scoped \`invoices\`, \`invoice_items\`, \`invoice_adjustments\`, append-only \`invoice_events\` and \`invoice_adjustment_events\`, plus normalized \`collection_followups\` and append-only \`collection_followup_events\`. Existing \`payments\` and \`payment_allocations\` remain the receipt ledger; payment allocations gain a validated composite foreign key to the tenant invoice.

An AFTER INSERT/UPDATE trigger projects the workspace compatibility write into normalized finance rows in the same transaction. It rejects missing/duplicate invoice IDs/numbers, invalid amounts/tax snapshots, unlinked payment receipts and payment/allocation mismatches. Issued invoice commercial facts and lines are immutable. Credit/debit notes follow Draft → Pending Approval → Approved → Issued and issued notes cannot be changed or removed.

The service-role-only \`recruitos_list_finance_workspace_registry\` and \`recruitos_get_finance_workspace_record\` RPCs now read normalized tables. They verify the tenant, require the service role and compare the workspace timestamp to \`recruitos_finance_registry_state\`. A stale or missing projection returns an explicit incomplete marker; finance list and detail routes return HTTP 503 and never load the full workspace as a fallback.

## Migration and verification

- Migration: \`supabase/migrations/20261129110000_recruitos_normalized_invoice_collection_registry.sql\`.
- Read-only preflight: \`supabase/verification/finance_normalized_registry_preflight.sql\`.
- Read-only postflight: \`supabase/verification/finance_normalized_registry_postflight.sql\`.
- Disposable-staging-only rollback: \`supabase/verification/finance_normalized_registry_rollback.sql\`.
- Contract tests: \`server/financeNormalizedRegistryMigration.test.js\`.

Apply and roll back only in disposable PostgreSQL/Supabase staging. Validate the full ordered migration chain, source backfill, foreign-key validation, immutable history, both payment/adjustment write orderings, stale projection behavior and two-tenant isolation before enabling any integration flag. No shared or production migration is part of this increment.
