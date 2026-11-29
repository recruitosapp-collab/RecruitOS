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

The flag is absent/false by default. While disabled, the Worker-only checkout and AI top-up paths stay reserved and fail closed. The exact webhook path is intentionally not reserved while the Worker flag is off because Node already has a webhook-parity handler; it may use only the guarded legacy fallback. The Node Cashfree gateway requires explicit `CASHFREE_ENV=sandbox` plus both client credentials, pins every request to the fixed sandbox origin, and disables webhook verification when those requirements are absent. If `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, or an isolated Preview API origin/tenant binding is unavailable, the webhook is unavailable rather than sent to another upstream. When the Worker flag is enabled, all three paths are handled natively and require the Worker environment's own sandbox mode, client ID and client secret. Missing sandbox mode, client ID, client secret, a non-sandbox mode, or invalid API version returns a configuration failure before any provider request. The optional webhook-secret override is not required; the Cashfree App Secret is the fallback signing secret.

Preview must not inherit Production Cashfree bindings or reuse any Production Cashfree credential. Preview/Production collisions fail closed.

## Webhook behavior

- Reads and verifies the exact raw body using HMAC-SHA256 over timestamp + body.
- Enforces the checkout/webhook byte ceiling while streaming the request body; an oversized `Content-Length` is rejected before reading, and chunked bodies are cancelled as soon as the limit is crossed.
- If the provider includes a top-level event type, it must be a non-empty string and must exactly match the normalized `payment_status` (`SUCCESS`, `FAILED` or `USER_DROPPED`). Unsupported or contradictory event names are rejected before order lookup; status-only payloads remain supported.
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
3. With the Worker flag off, verify checkout/top-ups stay reserved while the exact webhook uses only the sandbox-only Node parity fallback; verify the global fallback kill switch blocks it.
4. Run full Node tests, build and lint.
5. Use isolated Preview Supabase, tenant and sandbox credentials; never copy Preview data to Production.
6. Confirm no Production Cashfree credentials are present in Preview.

No plan/package prices are seeded by these migrations. No real payment or Production deployment is performed by this change.
