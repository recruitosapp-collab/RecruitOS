# RecruitOS SaaS Billing Invoice and Payment Registry

Status: prepared immutable source-of-truth migration and server adapter; not applied, not routed, and not connected to a payment provider.

## Scope

This is the SaaS subscription invoice/receipt registry, separate from the agency/client placement-invoice module. It records issued INR invoice facts and verified captured-payment facts so the refund ledger can reference actual source rows.

It does not implement checkout, payment attempts, recurring mandates, Cashfree webhooks, refunds, credit-note issuance, or tax-return filing.

## Immutable invoice source

- One row represents an issued INR SaaS invoice.
- Tenant/invoice UUID and tenant/invoice-number are unique.
- The invoice stores plan code/version, billing period, subtotal, GST, gross total, issue/due timestamps, registrar and an immutable JSON snapshot.
- Snapshot must contain a billTo object and 1–100 lineItems. Each line item has description, subtotalPaise, gstAmountPaise and totalPaise. The adapter and SQL RPC reconcile line totals to invoice header totals.
- The snapshot is capped at 64 KB and must not contain raw provider responses.
- Plan code/version are historical invoice facts. The current draft catalogue remains provisional and is not activated by this migration.

## Verified payment source

- One row represents a server-verified captured payment, not a pending order or failed attempt.
- It records provider code, provider order reference, provider payment reference, INR amount, allocated GST amount, paid time, verifier and an internal verification reference.
- Payment references are unique per tenant/provider and per tenant/invoice.
- Partial payments are supported. A transactional RPC locks the invoice and ensures aggregate captured amount does not exceed invoice gross total or aggregate GST allocation exceed invoice GST.
- GST allocation is supplied by the trusted server caller and bounded against the invoice; statutory tax allocation is not calculated here.
- Raw provider payloads, webhook signatures, secrets and credentials are never stored.

## Refund linkage

The migration adds composite tenant-aware foreign keys from refund accounts to issued invoices and verified payments. These constraints are initially NOT VALID so pre-existing refund snapshots can be reconciled safely. New inserts remain enforced, and a BEFORE INSERT trigger requires exact currency, paid amount and GST equality with the verified payment.

Run the read-only postflight in a disposable non-production database. Reconcile aggregate orphan/mismatch counts, then validate both refund-account foreign keys in a separately reviewed migration. Do not validate constraints against a shared or production database as part of this work.

## Security and rollout gates

- RLS enabled and forced on both new tables.
- Browser roles receive no table privileges or RPC execution.
- service_role receives SELECT only; INSERT occurs inside fixed-search-path SECURITY DEFINER RPCs.
- Invoice and verified-payment facts reject UPDATE/DELETE.
- The repository adapter closes over a validated tenant UUID and checks snapshot arithmetic, bounds, currency, timestamps and verification attribution.
- The adapter is not an authorization layer. A future authenticated route must enforce owner/finance permission and independently verify provider payment before calling registerVerifiedPayment.
- No plan price is activated. No TDS withholding, reverse charge, place-of-supply, HSN/SAC, mixed-rate statutory tax or GST credit-note calculation is included.
- The migration depends on the parent refund-ledger migration and is prepared only. PostgreSQL runtime, RLS, rollback and two-session concurrency tests remain pending in a disposable project.
- No Cashfree credentials were read and no provider request was sent. No authenticated route, production migration, deployment or real payment operation is enabled.

## Verification

Focused repository tests cover tenant closure, invoice line/header arithmetic, snapshot bounds, UTC timestamps, payment verification attribution, paise/currency validation, error sanitization, source foreign keys, immutable triggers, fixed search paths and read-only postflight. Full repository test/build/lint and PostgreSQL execution are intentionally deferred under the CI hold.
