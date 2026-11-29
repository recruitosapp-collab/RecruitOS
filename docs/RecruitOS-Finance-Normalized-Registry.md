# RecruitOS normalized invoice and collection-follow-up registry

Status: source persistence and normalized API read migrations committed for review; neither migration has been applied to any database.

## Persistence model

- `public.invoices` is the tenant-scoped parent record. Amounts are integer minor units plus ISO currency; issue/due dates are dates.
- `public.invoice_items` stores candidate/placement/requirement fee lines and is immutable after invoice issue.
- `public.invoice_adjustments` stores credit/debit notes. Approval moves forward only: Draft → Pending Approval → Approved → Issued. Issued notes cannot be rewritten.
- `public.invoice_events` and `public.invoice_adjustment_events` are append-only history.
- `public.payments` and `public.payment_allocations` remain the immutable receipt/allocation ledger. A validated composite tenant/invoice FK now prevents allocations to an absent invoice.
- `public.collection_followups` stores private owner, date, note and outcome metadata against a normalized payment. `collection_followup_events` is append-only.
- `recruitos_finance_registry_state` records the workspace timestamp last projected into normalized finance tables.

The existing workspace JSONB write contract is retained as a compatibility boundary. An AFTER INSERT/UPDATE trigger projects invoice and collection follow-up changes in the same database transaction as the workspace write. It rejects invalid or unreconciled finance rows, prevents deletion of issued/allocated invoices, and records deterministic append-only history. The migration backfills existing tenant workspaces atomically; any ambiguous row or payment mismatch aborts the migration rather than silently dropping financial history.

## Public API read behavior

The existing endpoints are unchanged:

- `GET /api/v1/invoices/{id}`
- `GET /api/v1/collections/{id}`
- `GET /api/v1/invoices`
- `GET /api/v1/collections`

The existing service-role RPC signatures remain stable, but their implementations now read normalized tables. Invoice `balance` is calculated from the base total, issued debit/credit notes and active (Recorded) payment allocations. `creditBalance` separately reflects an issued credit-note amount beyond invoice gross, matching the Finance UI. Voided payments do not reduce outstanding balance. Collection records are read from the immutable payment ledger and joined to normalized follow-up metadata.

If the workspace row timestamp does not match `recruitos_finance_registry_state`, list/detail RPCs return an explicit incomplete marker and the Worker returns HTTP 503. Finance list and detail routes never load the full workspace as a fallback.

## Security and release gates

- All tables have RLS enabled and direct privileges revoked from `public`, `anon`, `authenticated` and `service_role`; Worker reads/writes use fixed-tenant, service-role-only RPCs.
- All read RPCs verify the tenant and service role.
- Issued invoice base facts and line items are immutable. Credit/debit adjustments use monotonic approval and append-only history.
- Payment allocations remain tied to immutable payment receipts and a validated tenant/invoice foreign key; credit notes may create a separate credit balance without rewriting the receipt ledger.
- Preflight returns counts and issue codes only; it does not return invoice/client names.
- Postflight is read-only.
- Rollback is disposable-staging-only and requires `recruitos.allow_disposable_finance_rollback=true`; after rollback, reapply the prior finance read migrations.

Persistence migration: `supabase/migrations/20261129110000_recruitos_normalized_invoice_collection_registry.sql`.
Read RPC migration: `supabase/migrations/20261129120000_recruitos_normalized_finance_api_reads.sql`.

Do not apply to shared or production Supabase. First replay the full ordered migration chain in disposable PostgreSQL, inspect preflight blockers, verify backfill counts, exercise invoice/adjustment/payment/follow-up transactions, run rollback and reapply, then run signed-in two-tenant Worker API tests.
