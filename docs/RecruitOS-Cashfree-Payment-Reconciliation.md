# RecruitOS Cashfree Payment Reconciliation

Status: source-only, read-only Owner projection; Draft PR; no migration or Worker deployment has been applied.

## Purpose

Expose successful, signed Cashfree subscription-payment facts that have not yet been exactly linked to the immutable invoice/payment registry. This is an attention queue only. It does not create or issue invoices, register payments, mutate subscription state, or grant AI credits.

## Data source and matching

The projection reads only tenant-scoped rows from:

- `cashfree_webhook_events` where `event_type = PAYMENT_SUCCESS` and `outcome = applied`;
- the matching paid `cashfree_order_intents` row with the same merchant order and payment IDs;
- an optional `billing_payments` row matching the tenant, Cashfree provider and payment reference;
- the optional immutable invoice referenced by that payment row.

A payment is considered reconciled only when the immutable subscription tax snapshot is valid and the registered provider order, currency, paid amount and GST allocation exactly match the signed payment event and stored order intent.

The read projection returns only:

- invoice number when a conflicting registry row already points to an invoice;
- monthly/annual billing interval;
- subtotal, GST and the immutable expected order amount only when the tax snapshot is valid;
- captured amount, INR currency, server receipt time, attention outcome and a fixed reason code.

For an amount mismatch, the Owner can compare the captured amount with the stored expected order amount without seeing provider identifiers.

It never returns merchant order IDs, Cashfree payment IDs, tenant/actor IDs, idempotency keys, raw webhook bodies or payload hashes.

## Authorization and runtime boundary

- `GET /api/billing/cashfree-payment-reconciliation?limit=50`
- Requires an authenticated current workspace Owner.
- Worker route repeats the current Owner assertion inside the service-role-only RPC.
- RPC pins every query to the configured tenant and bounds page size to 1–100.
- The billing-read Worker route flag remains default-off; the endpoint is reserved while disabled and fails closed.
- The SQL migration is source-only and has not been applied.

## Important limitations

- This projection does not infer or generate a legal invoice number.
- It does not register a payment against an invoice, because no invoice-to-order relationship can be safely inferred from plan/amount alone.
- It does not alter an already-verified Cashfree payment or subscription.
- Manual invoice/payment registration remains a separate Owner workflow.
- Legal invoice issuance still requires verified platform issuer identity, an approved invoice-numbering/financial-year policy, and a complete tenant bill-to profile.

## Release gates

1. Execute the new repository, route, migration, route-config and Billing UI tests in a complete checkout.
2. Run the full Node suite, Vite build and oxlint.
3. Replay the chronological billing migration chain in disposable PostgreSQL and verify Owner revocation, grants/RLS, exact-match filtering, pagination and two-tenant isolation.
4. Prove genuine Preview Supabase and tenant isolation before any write-capable E2E or route enablement.
5. Keep all payment and Billing Worker flags default-off until those gates pass.

No provider request, payment/refund, migration application, Preview write, Production change, secret/DNS change or paid resource is part of this batch.
