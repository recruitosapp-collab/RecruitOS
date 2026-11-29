# RecruitOS Worker-native Cashfree sandbox lifecycle

This route family is opt-in and sandbox-only. It is not a production payment integration.

## Routes

- `POST /api/billing/cashfree/checkout` — owner-session subscription checkout.
- `POST /api/billing/cashfree/ai-topups` — owner-session published AI credit package checkout.
- `POST /api/billing/cashfree/webhook` — public Cashfree webhook ingress; verifies the raw-body HMAC before resolving an order.

The checkout request supplies only a published `planVersionId` or `packageVersionId`, interval where applicable, a same-origin customer phone, and an idempotency key. Tenant, amount, currency, credits, expiry and order ID are derived by tenant-scoped database RPCs. The provider order request is pinned to `https://sandbox.cashfree.com/pg`; no client-provided API origin is accepted.

The Worker requires a signed-in active workspace owner and calls `recruitos_assert_subscription_owner` before creating or attaching an order. Service-role RPC requests pin the tenant from the Worker runtime, not the request body.

## Required secrets and flag

Production Worker environment (still sandbox only):

- `CASHFREE_ENV=sandbox`
- `CASHFREE_CLIENT_ID`
- `CASHFREE_CLIENT_SECRET`
- optional `CASHFREE_WEBHOOK_SECRET` override (otherwise Cashfree's required `CASHFREE_CLIENT_SECRET` is used for webhook HMAC verification)
- optional `CASHFREE_API_VERSION` (defaults to `2025-01-01`)

Preview uses separate bindings:

- `RECRUITOS_PREVIEW_CASHFREE_ENV=sandbox`
- `RECRUITOS_PREVIEW_CASHFREE_CLIENT_ID`
- `RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET`
- optional `RECRUITOS_PREVIEW_CASHFREE_WEBHOOK_SECRET` override (otherwise the Preview `RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET` is used)
- optional `RECRUITOS_PREVIEW_CASHFREE_API_VERSION`

Enable only in an isolated, authenticated sandbox staging deployment with:

`RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED=true`

The flag is absent/false by default. The route is reserved while disabled so it cannot fall through to the legacy Node/Render proxy. Missing sandbox mode, client ID, client secret, a non-sandbox mode, or invalid API version returns a configuration failure before any provider request. The optional webhook-secret override is not required; the Cashfree App Secret is the fallback signing secret.

Preview must not inherit Production Cashfree bindings or reuse any Production Cashfree credential. Preview/Production collisions fail closed.

## Webhook behavior

- Reads and verifies the exact raw body using HMAC-SHA256 over timestamp + body.
- Uses an explicit webhook-secret override when configured, otherwise the required Cashfree API client secret. The fallback matches Cashfree's PG webhook-verification tool, which accepts App ID, Secret Key and the webhook signature/timestamp headers.
- Resolves the order server-side and obtains its tenant from the stored order.
- Verifies the provider order reference when present, amount in paise and INR currency.
- Uses a stable provider event key and payload SHA-256 for idempotent SQL reconciliation.
- Subscription payments and AI top-ups use separate tenant-scoped apply RPCs.
- Raw webhook bodies, signatures and provider secrets are not persisted or returned.

The Worker trusts only Cashfree's signed sandbox webhook and the database intent snapshot. Webhook order resolution is performed by the service-role-only global resolver; the tenant ID used for the apply RPC is taken from that persisted order, never from a webhook header or request body. This allows one Worker to reconcile orders for multiple tenants while the checkout RPCs remain pinned to the authenticated request tenant. The SQL apply RPC performs a second amount/currency/order-state check and records the idempotent event. Refund provider requests, subscription renewal/cancellation at Cashfree, invoices and customer-facing billing UI remain separate work.

## Release gates

Before enabling the flag:

1. Apply migrations `20261129190000` through `20261129198000` in chronological order to a disposable PostgreSQL database.
2. Test owner revocation, checkout retry after provider success/attachment failure, duplicate and conflicting webhook delivery, and tenant mismatch.
3. Run full Node tests, build and lint.
4. Use isolated Preview Supabase, tenant and sandbox credentials; never copy Preview data to Production.
5. Confirm no Production Cashfree credentials are present in Preview.

No plan/package prices are seeded by these migrations. No real payment or Production deployment is performed by this change.
