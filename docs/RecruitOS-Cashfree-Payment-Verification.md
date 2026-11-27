# RecruitOS Cashfree Payment Verification

Scope: recruitosapp-collab/RecruitOS.

## Purpose

The subscription verification path previously accepted a successful payment record when its order_id was absent (by substituting the pending order ID), accepted a missing payment_currency as INR, and could use the pending order ID as a fallback payment reference. It also selected the first successful payment when the provider returned more than one.

Those defaults are unsafe for a subscription activation decision. This increment fails closed on incomplete or ambiguous provider responses.

## Verification contract

A paid subscription is eligible for activation only when all of the following match the server-created pending checkout:

1. The pending order ID is present and the provider order explicitly returns the same order_id.
2. The provider order explicitly reports currency INR.
3. The provider order amount equals the pending amount, compared as integer paise.
4. Exactly one payment record has status SUCCESS.
5. That successful payment explicitly identifies the same order ID.
6. The successful payment explicitly reports currency INR.
7. The successful payment amount equals the pending amount, compared as integer paise.
8. A provider payment reference (cf_payment_id or payment_id) is present.
9. The provider order status is PAID.

Multiple successful payment records, a paid order without a matching successful payment, missing identifiers/currency, malformed amounts, or mismatches return a failure code and do not activate the subscription. A successful payment record while the order remains non-PAID stays pending.

Amounts are parsed from decimal INR strings/numbers with at most two fractional digits and compared as integer paise. Scientific notation, negative values, excess precision, non-finite values, values longer than 20 characters and unsafe integer ranges are rejected before BigInt conversion.

## Sandbox readiness

cashfreeSandboxReadiness(env) is a static preflight only. It:

- Defaults an unset environment to sandbox.
- Reports only missing variable names (CASHFREE_CLIENT_ID, CASHFREE_CLIENT_SECRET).
- Never returns credential values.
- Returns ready only for sandbox mode with both values present.
- Blocks production and unknown environment values from being considered sandbox-ready.
- Does not make a network request or create an order.
- Does not validate credential provenance; operators must supply sandbox-only values through the secret store before any sandbox lifecycle test.

The existing cashfreeConfig() production selection remains unchanged for the application's separately governed production deployment path. This increment did not invoke that path or use production credentials.

## Verification performed

- Focused Node.js tests cover explicit order/currency requirements, exact paise comparison, duplicate success records, missing payment reference, paid-order/payment mismatch and sandbox readiness.
- Cashfree gateway tests use fake credential strings and an injected fake fetch; they do not call Cashfree.
- No environment secret values were inspected or printed.
- No sandbox or production payment was created, queried, captured, refunded or reconciled.

## Remaining release gates

- Safe sandbox credentials must already be configured before any real sandbox lifecycle test is considered.
- Verify Cashfree webhook replay/idempotency against a disposable non-production environment.
- Reconcile multiple successful captures/refunds manually; this helper deliberately blocks ambiguous activation rather than choosing one.
- Persist subscription/payment/invoice events transactionally before production release.
- Customer-validated pricing, GST invoice policy, refund policy and provider approval remain prerequisites.
