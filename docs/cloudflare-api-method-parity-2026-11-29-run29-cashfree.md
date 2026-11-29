# RecruitOS Worker billing/Cashfree route addendum — 29 November 2026

This addendum records the Worker-native Cashfree sandbox routes added after the Run 28 route-parity inventory. It does not claim full billing route parity or production acceptance.

## New canonical route family

`worker-api/routeConfig.js` registers one `cashfree-billing` family before Data Migration and Public API:

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/billing/cashfree/checkout` | Owner-authenticated subscription order creation |
| POST | `/api/billing/cashfree/ai-topups` | Owner-authenticated published AI-credit package order creation |
| POST | `/api/billing/cashfree/webhook` | Public signed webhook ingress and payment reconciliation |

The family is reserved when disabled and returns 501 rather than falling through to Node/Render. The flag is exact-string opt-in: `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED=true`; `wrangler.jsonc` explicitly sets it to `false` and this change adds no secret values.

## Security contract

- Checkout requires the active workspace owner session and a fresh `recruitos_assert_subscription_owner` database assertion.
- Checkout body cannot choose tenant, amount, credits, currency or order ID. Published plan/package snapshots and tenant-scoped SQL RPCs derive them.
- Provider calls are pinned to `https://sandbox.cashfree.com/pg`; there is no configurable provider origin.
- Cashfree mode must be exactly `sandbox`; client ID and client secret are required. An optional webhook-secret override is supported; otherwise the required client secret is used for HMAC verification, matching Cashfree's PG webhook-verification tool.
- Preview uses dedicated `RECRUITOS_PREVIEW_CASHFREE_*` bindings. Any Production Cashfree binding present in a Preview Worker causes an isolation failure.
- Webhooks verify HMAC-SHA256 over the exact timestamp plus raw body before parsing or resolving an order. The dedicated webhook secret is required; there is no API-secret fallback.
- The service-role-only order resolver returns the persisted tenant and amount. The apply RPC receives that database-derived tenant, not a client or webhook tenant selector.
- Subscription and AI top-up events use separate tenant-scoped idempotent apply RPCs.
- No raw webhook body, signature or provider secret is stored or returned.

## Route parity impact

Run 28 listed six Node billing/Cashfree method/path combinations as gaps. This change makes the Cashfree webhook route native on the source branch. The remaining five Node parity combinations are:

- GET/POST `/api/billing/subscription`
- GET/POST `/api/billing/ai-ledger`
- GET `/api/billing/entitlements`

The two new checkout/top-up endpoints are Worker-only additions and are not counted as Node parity routes.

## Verification boundary

Focused Node regression files cover provider sandbox pinning, HMAC verification, owner-session checkout, amount/tenant derivation, idempotency handoff, cross-tenant order resolution, webhook signature rejection, order/amount mismatch and route-flag/Preview-secret isolation.

Full repository tests, Vite build, oxlint, disposable PostgreSQL replay/rollback, duplicate/concurrent webhook tests and authenticated two-tenant Cloudflare Preview E2E remain release gates. No payment, provider request, secret change, SQL application or Production deployment was performed by this source change.
