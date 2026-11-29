# RecruitOS Worker Gemini and AI credit foundation

Status: Draft integration on the current Data Migration + Public API Worker chain. All route flags remain off. No Gemini secret was read or configured and no provider request was made.

## Worker route and environment

- `POST /api/ai/generate` is registered in the canonical Worker route registry and dispatched by the existing Worker entrypoint.
- Gate: `RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED=false` by default.
- Production requires `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, the configured tenant binding and the server-only `GEMINI_API_KEY` secret.
- Preview requires its isolated Preview Supabase/tenant bindings and `RECRUITOS_PREVIEW_GEMINI_API_KEY`; the Worker rejects a Preview/Production Gemini key collision and does not fall back to the production key.
- The provider uses the fixed Google Generative Language origin and sends the key only in the server-side `x-goog-api-key` header. It is never returned to the browser, written to a URL or included in logs.
- Disabled Gemini and unimplemented `/api/ai/*` or `/api/billing/*` routes are reserved and fail closed; they do not fall through to the legacy Render API.

## Generation and credit lifecycle

1. Resolve the configured tenant and validate an active owner/member session and AI Assistant permission.
2. Read an immutable tenant/actor/month entitlement snapshot pinned to a published plan version and subscription revision.
3. Reserve through the tenant-locked, idempotent reservation RPC before contacting Gemini.
4. Check explicit tenant-level external-AI approval and, for candidate tasks, per-subject consent using opaque candidate references only. Prompt/document content is not sent to consent RPCs.
5. Generate an editable draft with the fixed Gemini provider.
6. Settle the reservation before returning the draft. Provider or authorization failures release the reservation.
7. The FIFO migration adds included, purchased, admin and unmetered buckets; purchased/admin lots require explicit expiry and are allocated in stable expiry/creation/UUID order. No grant, package or commercial price is seeded by this branch.

The handler is review-first only: it does not update candidates, rank/reject people, send email, schedule interviews or trigger workflows.

## Source-only migration order

Apply only in a disposable non-production PostgreSQL database after review:

1. Existing tenant/session and `ai_credit_ledger` foundation.
2. `20261127110000_recruitos_ai_credit_reservations.sql`.
3. `20261127133000_recruitos_ai_credit_ledger_semantics.sql`.
4. `20261127200000_recruitos_worker_ai_entitlement_consent.sql`.
5. `20261127210000_recruitos_worker_subscription_cashfree_lifecycle.sql`.
6. `20261128010000_recruitos_worker_billing_read_projection.sql`.
7. `20261128030000_recruitos_ai_credit_fifo_admin_adjustments.sql`.
8. `20261128040000_recruitos_cashfree_ai_credit_topups.sql`.
9. `20261128050000_recruitos_ai_processing_consent_lifecycle.sql`.

The migrations add tenant-scoped reservation/entitlement linkage, subscription snapshots, billing read projections, FIFO allocation lots, Cashfree order intents, append-only payment history and append-only tenant/candidate consent events with RLS + FORCE RLS and tenant advisory-lock serialization. The final consent migration preflights the preceding Cashfree top-up tables. All are source-only; none was applied in this integration.

## Owner-managed external-AI consent

- `GET/POST /api/ai/consent` is a separate owner-session route behind `RECRUITOS_WORKER_AI_CONSENT_ROUTES_ENABLED=false` by default. It does not require Gemini credentials.
- The AI Assistant shows the consent panel only to workspace owners. It distinguishes tenant-wide and candidate-specific status and never implies consent was collected merely because a record exists.
- POST requires same-origin confirmation, a consent version, a non-PII evidence reference and matching `Idempotency-Key` header/body.
- Tenant-scoped `recruitos_set_ai_processing_consent` and `recruitos_read_ai_processing_consent` RPCs bind to the Worker tenant, require active membership/current candidate existence, serialize with the AI authorization lock and append immutable audit events. The event stores a SHA-256 hash of the evidence reference, not the evidence document.
- Candidate grants are accepted only for current candidate UUIDs in the same tenant. Generation rechecks tenant and candidate consent immediately before external processing. No consent records are seeded or presumed.

## Subscription, billing and Cashfree routes added (still default-off)

The current Worker registry now includes these separate route groups:

- `GET/POST /api/billing/subscription` for subscription read and owner-authorized lifecycle actions.
- `POST /api/billing/cashfree/webhook` for signed Cashfree sandbox events.
- `GET /api/billing/entitlements` and `GET /api/billing/ai-ledger` for tenant-scoped billing projections.
- `POST /api/billing/ai-credits/admin-adjustment` for owner-approved, expiring grant/revoke operations.
- `POST /api/billing/ai-credits/refund` for idempotent owner-approved full refunds.

Every route has its own default-off flag. Checkout and webhook verification require explicit `CASHFREE_ENV=sandbox`, a client ID and client secret; the provider is pinned to `https://sandbox.cashfree.com/pg`. Production mode is rejected. Cashfree checkout and webhooks are disabled on Preview; any Preview Cashfree credential bindings cause a fail-closed collision response. Preview may read its own billing projection but cannot create payment orders. Production webhooks never accept a client-selected tenant; the tenant is resolved only from the verified durable order. Missing sandbox credentials or safe URLs fail closed before a provider request.

Top-up package versions and commercial prices/credit quantities are not seeded. Purchased credits are granted only after verified sandbox payment and are allocated through the FIFO ledger. No Cashfree request or payment was made.

## Deliberately not enabled / remaining work

- Gemini generation, subscription, billing-read, AI refund, AI adjustment and Cashfree route flags all remain false in Wrangler defaults.
- The owner-managed tenant/candidate consent grant/withdraw UI and its lifecycle migration (PR #197 chain) remain a prerequisite before AI generation can be enabled.
- The Node API rollback path now reserves and settles through the durable tenant-scoped reservation RPC client instead of the revoked legacy usage-record RPC. Full Node tests and staging concurrency remain release gates.
- Admin subscription/plan publication and commercial package approval remain separate prerequisites; no plan or top-up package is seeded.
- Full PostgreSQL migration replay/rollback/concurrency and authenticated two-tenant Cloudflare E2E remain release gates.
- No real payment or Gemini request is permitted in this Draft.

## Verification gates

- Full Node suite, Vite build and oxlint on a complete checkout.
- Disposable PostgreSQL migration replay, rollback, reservation concurrency, expiry, FIFO allocation and idempotent settlement/refund tests.
- Authenticated two-tenant Cloudflare Preview E2E, including consent withdrawal racing generation and provider failure releasing reservations.
- Verify separate Production/Preview Supabase, tenant, Gemini and encryption bindings before any route flag is enabled.
