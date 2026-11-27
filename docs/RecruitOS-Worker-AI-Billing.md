# RecruitOS Cloudflare Worker AI/Billing integration

Date: 2026-11-27

Repository: recruitosapp-collab/RecruitOS

This source increment ports the existing PR #118 durable AI reservation lifecycle, PR #132 ledger semantics and PR #136 Gemini Worker provider onto the latest Platform Foundation branch (parent PR #149). Route registration is included as a coordinated child change; no production flag or route is enabled.

## Worker routes

| Endpoint | Method | Behavior |
|---|---|---|
| /api/ai/generate | POST | Review-first Gemini draft; reserve → tenant candidate lookup → explicit external-AI consent audit → Gemini → durable settlement |
| /api/billing/entitlements | GET | Plan-versioned durable snapshot plus included-credit balance and usage |
| /api/billing/ai-ledger | GET | Owner-only tenant-scoped append-only ledger read |
| /api/ai/usage | GET | Durable successful-generation usage meter |
| /api/billing/ai-ledger/refund | POST | Owner-only idempotent compensating refund for a committed versioned generation |

All route groups are feature-flagged and default off. The request tenant comes only from the Worker runtime/tenant resolver. Browser payloads cannot override tenant IDs or credit limits.

## Required Worker configuration

- RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED=true to enable the Gemini generation route.
- RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED=true for durable entitlement, usage, ledger and refund routes.
- Existing RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED also dispatches /api/ai/usage through the durable handler.
- SUPABASE_URL, SUPABASE_SECRET_KEY and the correct server-side RECRUITOS_TENANT_ID are required.
- GEMINI_API_KEY must be a Cloudflare Worker secret binding; it is sent only in the x-goog-api-key header. GEMINI_MODEL is optional.
- Cashfree routes remain unwired. Their route preflight requires CASHFREE_ENV=sandbox, CASHFREE_CLIENT_ID, CASHFREE_CLIENT_SECRET and CASHFREE_WEBHOOK_SECRET; production mode is rejected. No real payments are performed.

Do not set flags until Cloudflare secret presence, exact tenant binding, DPDP consent evidence and disposable staging are verified.

## Durable database contract

Source migration order:

1. 20261127110000_recruitos_ai_credit_reservations.sql — tenant-locked expiring reservations and atomic success/failure settlement.
2. 20261127133000_recruitos_ai_credit_ledger_semantics.sql — append-only ledger event semantics.
3. 20261127160000_recruitos_worker_ai_billing.sql — immutable monthly plan-version snapshots, reservation/ledger provenance, explicit external-AI consent events, metadata-only processing audit and compensating refunds.

The versioned reservation wrapper rechecks that the supplied snapshot is still the latest effective snapshot under the same tenant advisory lock used by reservation/settlement/refund. Finite-credit snapshots must enable enforcement; only a null-credit explicitly unmetered plan can disable it. Existing monthly grant and legacy-usage idempotency rows are compared against the snapshot and a mid-month mismatch is rejected rather than silently reusing stale credit terms. Successful usage ledger entries inherit snapshot ID and plan version from their reservation. Refunds append a positive entry in the original bucket with the original expiry; they never update or delete ledger history.

Consent authorization locks sorted subject references against concurrent grant/withdraw events. It returns an audited denial when a candidate has no latest explicit grant. The consent event write RPC is service-role-only and is not exposed to the browser; Core Modules must call it only after capturing candidate consent evidence. Prompts and document content are not stored in processing audit rows.

## Fail-closed behavior

- No durable entitlement snapshot → 503 before reservation.
- Candidate task with unknown tenant candidate reference → rejected before reservation.
- Missing/withdrawn external-AI consent → reservation released; Gemini is not called.
- Gemini error/timeout/invalid output → reservation release.
- Settlement unavailable → generated content withheld.
- Refund requires owner, committed versioned reservation, matching usage ledger and deterministic idempotency key.
- Unsupported billing methods and unimplemented subscription/Cashfree routes return 405/501 while their route flags are enabled; no JSON-settings mutation fallback is used.

## Explicitly incomplete

- Purchased/admin-adjusted credits and FIFO/expiry bucket spending.
- Durable plan catalogue and full trial/free-plan/subscription lifecycle.
- Cashfree sandbox order creation, webhook signature verification and idempotent payment lifecycle.
- Candidate external-AI consent capture UI and workflow integration from PRs #65/#67.
- Worker-native resume extraction and model-discovery routes.
- PostgreSQL migration replay, two-session concurrency, transaction rollback, consent-withdrawal race and refund runtime tests. 69 source/contract tests have been executed in an isolated V8 harness (64 Worker/repository/provider tests + 5 SQL static contracts); the Node test runner remains unexecuted.
- Full Node test runner, Worker build, Cloudflare runtime and signed-in staging E2E.

The PRD pricing values are proposed, not commercially approved. No plan versions are seeded by this migration. No production migration, deployment, secret change, real payment or Render removal is performed by this source increment.
