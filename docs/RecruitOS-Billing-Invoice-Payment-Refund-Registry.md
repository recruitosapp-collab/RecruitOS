# RecruitOS Billing Invoice, Payment and Refund Registry

## Current integration

This branch ports the existing invoice/payment registry and refund-ledger work from the open PR chain (#107 → #110 → #113) onto the current Cloudflare billing foundation. It does not introduce a second payment ledger or perform any provider operation.

The original Node/Supabase adapters remain on their existing branches. This branch adds a Worker-native adapter that calls the same database RPC contract with a tenant ID pinned at construction time.

## Migration order

1. `20261130180000_recruitos_billing_refund_ledger.sql`
   - Immutable verified-payment refund-account snapshot.
   - Append-only refund event ledger and transactional state machine.
   - Service-role-only RPC execution.
   - Current active tenant Owner assertion inside each write RPC.
2. `20261130181000_recruitos_billing_invoice_payment_registry.sql`
   - Immutable issued invoice snapshots.
   - Immutable provider-verified captured payment records.
   - Composite tenant/invoice/payment relationships.
   - Refund-account source guard and NOT VALID reconciliation foreign keys.

Both migrations depend on the existing billing/Owner foundation, including `recruitos_assert_subscription_owner(uuid,text)` from the current subscription migration chain.

## Authorization and tenant isolation

- Every write RPC requires the Supabase `service_role` claim and invokes `recruitos_assert_subscription_owner` inside the same transaction using the supplied actor UUID and tenant UUID.
- The Worker adapter receives a single tenant UUID at construction. Its methods do not accept a tenant override.
- All read queries add `tenant_id=eq.{configured tenant}` and invoice/payment filters. Returned rows are rechecked against the configured tenant and requested invoice/payment identity.
- Direct table writes are revoked from service_role; service_role receives read-only SELECT. Mutations happen only through the authorized RPCs.
- The current role model is Owner-only. No Finance role is assumed or granted. Add a Finance permission only after the platform permission model and audit policy are explicitly defined.
- Provider callbacks are not exposed through this repository. Future webhook-driven writes must use a separate server-verified system path and must not bypass the tenant/actor assertions.

## Invoice registry

`billing_invoices` stores an immutable issued invoice header and bounded JSON snapshot. The Worker adapter requires:

- Stable invoice UUID and invoice number.
- Plan code and immutable plan version.
- Billing-period start/end dates.
- INR currency and integer-paise subtotal, GST and total.
- Canonical UTC issue/due timestamps.
- A bill-to object and 1–100 line items.
- Exact line-item arithmetic and header reconciliation.
- A bounded snapshot of at most 64 KB.

No GST rate, GSTIN, legal entity, bill-to identity, tax treatment or invoice-number sequence is invented. These values must come from approved business/accounting inputs.

## Payment registry

`billing_payments` stores immutable provider-verified captured payments. Partial payments are supported, but cumulative paid amount cannot exceed the invoice total. GST allocation is reconciled when the invoice is fully paid.

The registry does not itself call Cashfree or verify a webhook. A future route may register a payment only after independent sandbox provider order/payment readback, signature verification where applicable, order/amount/currency matching, replay protection and current Owner authorization.

## Refund ledger

`billing_refund_accounts` records an immutable INR payment snapshot used to bound refund totals. The following migration adds composite invoice/payment foreign keys and a source trigger that rejects mismatched payment snapshots.

`billing_refund_events` is append-only and uses deterministic idempotency keys:

- `refund_requested` — reason required.
- `refund_approved` — separate approval reference required.
- `refund_submitted` — provider refund ID and provider idempotency key required.
- `refund_succeeded` or `refund_failed` — must reference the submitted provider refund ID.
- `refund_tax_reviewed` — tax disposition and review reference required; a credit-note reference is required only when a credit note is issued.

The SQL state machine serializes transitions per tenant/invoice/payment, prevents approved refunds from exceeding the captured payment, rejects contradictory or out-of-order transitions, and enforces event idempotency. It does not contact a payment provider or issue a credit note.

## Worker adapter

`worker-api/billingRegistryRepository.js` exposes:

- `registerInvoiceSnapshot`
- `registerVerifiedPayment`
- `registerRefundAccount`
- `appendRefundEvent`
- `getInvoice`
- `listInvoicePayments`
- `listRefundEvents`

No HTTP route or UI is wired in this batch. Refund operations remain unavailable to customers until a role-aware Billing UI, sandbox provider refund integration, order-status readback and refund webhook reconciliation are implemented.

## Verification

`supabase/verification/billing_invoice_refund_registry_postflight.sql` is read-only. Run it only against a disposable, isolated database after replaying both migrations. It checks RLS/forced RLS, service-role read-only grants, function execute grants, Owner assertions, append-only/source triggers, FK validation state and aggregate orphan/mismatch counts.

The refund-account invoice/payment foreign keys are intentionally `NOT VALID` for existing data reconciliation. New inserts are still checked. Do not validate these constraints until the postflight reports zero orphans and mismatched snapshots.

## Safety

- Source-only migrations; do not apply to Production or shared stable Preview.
- No Cashfree or other payment-provider request is made.
- No real or sandbox payment is initiated.
- No invoice, payment, refund or credit note is created.
- No tax defaults or commercial values are seeded.
- Do not enable write-capable Preview routes until genuine Preview DB isolation and tenant isolation are proven.
