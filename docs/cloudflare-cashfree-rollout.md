# Cloudflare Worker Cashfree rollout

The Worker-native payment API is gated by `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED` and is disabled by default.

## Routes

- `POST /api/billing/subscription` with `action: "start_checkout"`
- `POST /api/billing/subscription` with `action: "verify_checkout"`
- `POST /api/billing/cashfree/webhook`

The Worker reuses the existing RecruitOS plan quote, Cashfree order/payment verification and billing invoice lifecycle. The API never activates a paid plan from the browser return URL alone: it fetches the Cashfree order and payment records, validates INR currency and exact amount, and requires a successful payment.

## Atomic Supabase persistence

The migration `20261125110000_recruitos_cashfree_worker_payments.sql` adds:
- `recruitos_add_cashfree_pending_payment` to append a pending order under a row lock.
- `recruitos_finalize_cashfree_payment` to mark an order paid, activate the subscription and append its invoice atomically.
- Both RPCs are service-role-only and tenant-scoped.

The follow-up migration `20261125112000_recruitos_cashfree_worker_payment_fix.sql` hardens JSON validation and explicit JSON array aliases. Duplicate webhook deliveries return an already-paid result without creating another invoice or subscription activation.

## Required Cloudflare secrets and variables

Secrets:
- `CASHFREE_CLIENT_ID`
- `CASHFREE_CLIENT_SECRET`
- `CASHFREE_WEBHOOK_SECRET` (optional; defaults to the client secret, but a dedicated webhook secret is preferred)

Non-secret variables:
- `CASHFREE_ENV=sandbox` for initial verification; change to `production` only after Cashfree production credentials and webhook URL are configured.
- `CASHFREE_API_VERSION=2025-01-01` (optional; this is the code default).
- `RECRUITOS_APP_URL=https://recruitos.recruitos-app.workers.dev` (optional; the request origin is used by default).
- `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED=true` only after the secrets, Supabase RPCs and test suite are verified.

Keep the Cashfree webhook URL configured in the Cashfree dashboard as:
`https://recruitos.recruitos-app.workers.dev/api/billing/cashfree/webhook`

## Rollout

1. Configure Cashfree sandbox secrets in the Cloudflare Worker without exposing them in GitHub or ChatGPT.
2. Keep the Worker Cashfree route flag off until PR code is merged and validation passes.
3. Enable the billing read route and Cashfree route flags together.
4. Confirm the billing page reports checkout available in sandbox.
5. Test order creation, pending order persistence, browser return verification, webhook signature verification, amount mismatch rejection, duplicate webhook delivery, and invoice/subscription activation.
6. Confirm the settings payload has exactly one paid invoice and one active subscription after duplicate notifications.
7. Only after sandbox testing, configure production Cashfree credentials and webhook delivery, then switch `CASHFREE_ENV=production`.

No production Cashfree secrets or checkout settings were changed by adding the code or database migrations.
