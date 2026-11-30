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

The tenant-pinned, read-only registry is exposed to current workspace Owners through the Worker:

- `GET /api/billing/invoices?limit=50` lists the newest issued invoices for the configured tenant.
- `GET /api/billing/invoices/:invoiceId` returns the immutable invoice snapshot, verified payment summary and append-only refund history.
- The repository filters every read by the configured tenant and invoice UUID. The Worker rechecks current Owner membership in the database before either endpoint.
- The API intentionally omits tenant IDs, registrar/verifier actor IDs, provider payment references, provider order references, provider refund IDs, idempotency keys and approval references from the UI projection.
- Invoice list/detail paths are Worker-reserved and fail closed while `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` is false; they do not fall through to an unreviewed legacy handler.
- Admin > Billing displays issued invoices, verified payment amounts and refund-event history. This is read-only; no refund provider operation is exposed.

Refund writes and Cashfree refund webhooks remain unavailable. The current Cashfree webhook accepts only the three verified payment event types and rejects `REFUND_SUCCESS` before resolving an order or invoking any RPC. Do not route asynchronous refund events through the Owner-only `recruitos_apply_billing_refund_event` RPC. A separate service-role-only reconciliation RPC and Worker handler must be added only after the exact Cashfree refund webhook schema and signature contract are verified from current official documentation.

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


## Cashfree order-status readback

Worker route: `GET /api/billing/cashfree/orders/{order_id}`.

The route requires the current active workspace Owner and uses a tenant-pinned, service-role-only `recruitos_cashfree_read_order_status` RPC. The RPC reads the exact order from either the subscription order-intent table or the AI top-up order-intent table, rejects ambiguous cross-kind identities, and returns only a bounded status/amount/version projection. It does not return provider payment IDs or customer details.

The route does not call Cashfree and does not mutate payment state. `intent` and `provider_created` are displayed as `pending`; `paid`, `failed`, and `expired` are read from the persisted order row. Those rows change only in the existing signed-webhook settlement RPCs. The Billing return UI is intentionally not yet wired to this route on the canonical Data Migration branch: its current page still uses the legacy `verify_checkout` action. Port the durable Billing read and Worker checkout UI from the separate billing stack before exposing order-status readback in the UI.

The read route is Worker-reserved while disabled. When enabled it requires the normal tenant Supabase bindings but does not require Cashfree provider credentials; checkout and webhook paths still require explicit sandbox credentials. The route flag remains default-off and must not be enabled against shared stable Preview.

### Refund webhook design gate

The current `recruitos_apply_billing_refund_event` write RPC requires an active Owner assertion for every event. Do not call it directly from a provider webhook: an asynchronous webhook has no interactive Owner session, and an Owner may have been revoked after refund submission. Add a separate service-role-only webhook reconciliation RPC that resolves the tenant from the exact stored Cashfree order/refund identifiers, verifies provider refund ID, amount and currency against the submitted refund, and appends terminal outcomes with deterministic idempotency/replay protection. The current event RPC also does not enforce a distinct requester and approver; decide whether dual control is required before exposing refund initiation.
