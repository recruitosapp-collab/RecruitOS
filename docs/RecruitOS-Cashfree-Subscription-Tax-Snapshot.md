# Cashfree Subscription Tax Snapshot

## Problem

The Billing page already displayed an 18% GST line, rounded to whole INR, but the subscription order-intent RPC stored and returned only the published plan subtotal. The Cashfree provider therefore received a lower amount than the amount shown in the Billing quote.

## Contract

For subscription orders only:

- Subtotal is derived from the immutable published plan version and selected billing interval.
- GST is 18% (1,800 basis points), rounded to whole INR, then represented in integer paise.
- Integer formula: gstPaise = floor((subtotalPaise * 18 + 5,000) / 10,000) * 100.
- Gross amount is subtotalPaise + gstPaise.
- Worker, repository and Billing UI all validate the same snapshot before checkout or payment confirmation.
- AI credit top-up package amounts are unchanged; they remain independently published package amounts.

The database stores subtotal, GST and rate on the order intent. A check constraint enforces the arithmetic. The order resolver and Owner order-status projection return the same snapshot.

## Legacy intents

Existing subscription order intents are deliberately not backfilled because their historical tax treatment cannot be inferred safely. A duplicate request for a legacy intent without a tax snapshot fails closed. The webhook resolver and a database trigger also reject a new PAYMENT_SUCCESS settlement for a subscription intent without a matching snapshot.

A failed legacy order can be replaced with a new checkout and new idempotency key. Existing paid orders are not rewritten.

## Safety

- The migration is source-only and has not been applied.
- No Production/shared-Preview data or database was read or changed.
- No Cashfree API request, payment, refund, secret change or Worker deployment was performed.
- Billing, Cashfree and related Worker flags remain default-off.
- No write-capable Preview E2E was run.

## Release gates

1. Run the focused Cashfree repository, route, UI and migration tests in a complete local checkout.
2. Run the full Node suite, Vite build and oxlint.
3. Replay migrations in a disposable PostgreSQL instance, including a legacy order with null tax fields and a new immutable snapshot.
4. Verify a signed sandbox webhook with the exact gross amount and reject subtotal-only, mismatched amount/currency and legacy order success events.
5. Do not enable the route until genuine Preview Supabase isolation and tenant isolation are proven.
