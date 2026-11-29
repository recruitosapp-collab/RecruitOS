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
5. `20261128030000_recruitos_ai_credit_fifo_admin_adjustments.sql`.

The migrations add tenant-scoped reservation/entitlement linkage, RLS + FORCE RLS, append-only history and tenant advisory-lock serialization. No migration was applied in this integration.

## Deliberately not enabled / remaining work

- The route remains default-off until Gemini secret presence, consent lifecycle, published plan snapshots and authenticated staging are verified.
- The owner-managed consent grant/withdraw UI and its lifecycle migration remain a separate dependency to integrate.
- Subscription mutation/renewal/cancellation/grace routes and Cashfree subscription/top-up/refund lifecycle are not registered in this increment. Their paths are reserved and return 503 rather than reaching Render.
- Worker owner adjustment/refund routes and Admin UI remain follow-up work.
- Node API fallback must use the durable reservation RPC before the reservation migration is applied; the separate Node reservation integration remains a release dependency.
- No real payment or Gemini request is permitted in this Draft.

## Verification gates

- Full Node suite, Vite build and oxlint on a complete checkout.
- Disposable PostgreSQL migration replay, rollback, reservation concurrency, expiry, FIFO allocation and idempotent settlement/refund tests.
- Authenticated two-tenant Cloudflare Preview E2E, including consent withdrawal racing generation and provider failure releasing reservations.
- Verify separate Production/Preview Supabase, tenant, Gemini and encryption bindings before any route flag is enabled.
