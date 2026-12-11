# Cloudflare billing read routes

RecruitOS has a Worker-native implementation for these endpoints:

- `GET /api/billing/entitlements`
- `GET /api/billing/subscription`
- `POST /api/billing/subscription` for `start_trial`, `switch_to_free`, and free-plan `change_plan`

The implementation reuses the existing plan catalogue, entitlement calculation, subscription lifecycle, active-job usage, and AI credit ledger mapping.

## Explicit activation gate

The routes are not active unless `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=true` is set on the Worker and the Supabase URL, service key, and tenant UUID are present.

The current production gate remains off. Do not enable it until the native session flow is fully compatible with every remaining API route and the production user store has been reconciled.

The limited-write trial/free-plan handlers currently use an isolate-local in-memory queue and JSON workspace settings. That queue is not a cross-isolate or multi-instance transaction. Keep the flag disabled until trial/subscription mutations move to a durable tenant-scoped atomic database RPC and concurrency/retry behavior is validated in disposable staging.

## Payment actions intentionally remain upstream

Cashfree checkout creation, payment verification, and webhook handling remain on the existing API. The Worker does not claim checkout is available; it reports `checkoutAvailable: false` until a verified payment integration is migrated and configured.

Paid plan activation must continue to require verified Cashfree payment. The Worker only supports trial start and switch-to-free transitions.

## Rollback

Turn off `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` to return all billing requests to the existing API. No data migration or destructive database operation is required to roll back this read/limited-write route.
