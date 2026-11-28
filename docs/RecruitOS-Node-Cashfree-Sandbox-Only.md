# RecruitOS Node Cashfree sandbox-only lifecycle

The Node API fallback is intentionally sandbox-only. It must never create or verify orders against Cashfree production.

## Readiness contract

- `CASHFREE_ENV=sandbox` must be explicitly configured.
- Both `CASHFREE_CLIENT_ID` and `CASHFREE_CLIENT_SECRET` must be present.
- Missing environment mode, missing credentials, unsupported modes and `CASHFREE_ENV=production` all disable checkout and webhook verification.
- Production credentials are not copied into the returned runtime config.
- The HTTP client always targets the fixed `https://sandbox.cashfree.com/pg` origin. No environment-provided base URL can redirect a request to production.
- `verifyCashfreeWebhookFromConfig` rejects disabled or non-sandbox configurations.

## Failure behaviour

When sandbox mode or either credential is absent, order creation, order lookup, payment lookup and webhook verification fail closed before network access. The subscription endpoint reports checkout unavailable; no real payment can be initiated through this Node fallback.

The Cloudflare Worker Cashfree provider has its own fixed sandbox origin and explicit sandbox-mode check. Keep both paths sandbox-only until the product owner explicitly authorizes a separate production payment rollout and its release controls.
