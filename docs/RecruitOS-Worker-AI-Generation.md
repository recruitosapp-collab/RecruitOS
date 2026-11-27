# RecruitOS Worker-native AI generation and credit reservations

Status: implementation module and provider-independent tests added; route registration and staging rollout remain gated. Scope: `recruitosapp-collab/RecruitOS` only.

## Owner decision

New AI/billing backend work targets Cloudflare Workers + Supabase. Do not add new AI or billing features to the Render Node API. Keep the existing Render fallback until route parity and rollback are proven; this change does not alter production routing or remove Render.

## Implemented in this slice

- `worker-api/aiCreditRepository.js` binds the Supabase project origin, service-role key and normalized tenant UUID in a server-only closure.
- The repository calls `recruitos_ai_credit_reserve_with_snapshot` and `recruitos_ai_credit_settle_reservation`; each new reservation is linked to the immutable entitlement snapshot ID, plan code and plan version. Tenant IDs in request bodies cannot override the bound tenant.
- `worker-api/geminiProvider.js` reads the Gemini key from a Worker secret binding supplied by the route composition root. It sends the key only in the `x-goog-api-key` header to the fixed Google Generative Language origin.
- `worker-api/aiGenerationRoutes.js` implements the review-first `POST /api/ai/generate` handler. It requires a durable session, active user, editable AI Assistant role, same-origin request, UUID idempotency key and an injected durable plan-versioned entitlement snapshot; it never derives credit limits from JSON settings.
- The route reserves before provider work, requires a tenant-bound `consent.authorizeAndAudit` check for `external_ai_processing` with opaque subject references, commits the usage ledger before returning content, and releases on consent denial/provider failure/timeout/empty output. The consent verifier receives no prompt or document content. If consent, settlement or release cannot be confirmed, the route fails closed and does not return generated content.
- AI output is explicitly marked as a draft requiring human review. The route never sends email, updates candidate records, makes hiring decisions or triggers consequential workflows.
- Credit ledger and reservation metadata retain task, actor and generation provenance without persisting the prompt or generated content.

The provisional current reservation RPC meters one credit per successful generation. This is not an approved provider-cost rate card. Do not add automatic top-ups or paid overage.

## Platform Foundation route-registration contract

Route registration is intentionally not changed in this PR because `worker.js` and `worker-api/routeConfig.js` are owned by Platform Foundation. Integrate this module there as a separate, coordinated change:

1. Add an `ai-generation` route group for `POST /api/ai/generate`, gated by `RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED=true`.
2. Require `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, the already-resolved `runtimeTenantId`, and `GEMINI_API_KEY`. Validate binding presence without returning secret values.
3. The Worker now composes `createTenantStoreRepository`, `createSessionRepository`, `createAiCreditReservationRepository`, `createAiGovernanceRepository` and `createGeminiProvider` from the same resolved tenant. The governance repository calls `recruitos_billing_get_ai_credit_snapshot` and `recruitos_authorize_external_ai_processing` through tenant-closure-bound RPCs. Pass those dependencies to `handleAiGenerationRoute`. The entitlement reader must return an authoritative plan ID/version, included-credit limit, prior usage and enforcement flag from durable state; do not use the legacy JSON settings or browser values. The consent verifier must atomically confirm the approved external-AI purpose and append a metadata-only audit event; it must not receive prompt/document content.
4. Dispatch the native handler before the legacy proxy fallback. Once the feature flag is enabled, missing auth store, consent verifier, Gemini secret or RPC configuration must return a Worker 503; it must never fall through to Render.
5. Keep the flag off until the reservation migrations have passed disposable PostgreSQL tests and the Worker route has passed signed-in staging tests.

Do not put `GEMINI_API_KEY` in `wrangler.toml`, Git, frontend variables, build-time Vite variables, logs or browser requests. Configure it only as a Cloudflare Worker secret after owner-approved sandbox setup. The latest Cloudflare migration inventory PR #135 reported no Gemini secret binding at its inspection time; no secret was created or read in this slice.

## Existing billing/subscription gates

`billingLifecycleRoutes.js` and `billingLifecycleRepository.js` replace the Worker dispatch to the legacy JSON-settings billing handler for entitlements, subscription reads, AI-ledger reads, trial start, switch-to-Free and cancel-at-period-end. These routes use tenant-scoped durable RPCs and are gated by `RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED` plus `RECRUITOS_WORKER_AI_BILLING_RPC_VERSION=20261127170000`. Cashfree orders/webhooks and credit purchase/refund mutations remain fail-closed and are the next implementation slice.

## Release blockers / unverified

- Reservation migrations from PR #118 / PR #132 and the new plan-versioned entitlement/consent migration are draft and unapplied. The connected RecruitOS Supabase project is shared; no disposable non-production PostgreSQL target is configured.
- No PostgreSQL two-session concurrency, rollback, RLS/grant runtime, or signed-in Worker staging test has been run.
- No `GEMINI_API_KEY` Worker secret was available/configured. Gemini tests use injected fake fetch and fake keys only; no Google API request was sent.
- The handler is not yet registered in `worker.js` or `routeConfig.js`; this is deliberately coordinated with Platform Foundation.
- The current candidate-consent PRs #65/#67 record consent capture/withdrawal but do not yet expose a provider-specific `external_ai_processing` verification + audit RPC or legal-approved purpose code. The consent verifier is therefore an integration blocker, not implemented by this slice.
- The draft migration adds plan versions, tenant subscriptions, immutable entitlement snapshots, consent records/audit and a snapshot-bound reservation wrapper. No plan versions are seeded, and the consent table has no capture UI/API yet; therefore no AI generation request can be authorized until the plan catalogue and DPDP consent capture are approved and populated.
- PDF/DOCX binary extraction, candidate document ingestion, task-specific credit rates, provider cost metering, prompt/output persistence, AI audit UI, Cashfree checkout/webhooks, purchased/admin FIFO lots and refunds remain separate work.
- Full repository `npm test`, `npm run build`, oxlint and Cloudflare runtime tests remain pending.

## CI and safety

- Every commit in this branch includes `[skip ci]`; CI is intentionally deferred.
- No GitHub Actions dispatch, rerun, retry or manual trigger.
- No migration applied to shared/production Supabase, no deployment, no Render deletion/routing change, no secret mutation and no real payment.
- No Recruzant AI repository, code or PRD used.

## Focused verification — 2026-11-27

- **39/39** provider-independent cases executed against the exact committed GitHub blobs in an isolated V8 harness with Fetch API polyfills:
  - Supabase AI-credit repository: 6 cases.
  - Gemini provider: 6 cases.
  - AI generation route: 27 cases.
- Coverage includes tenant-bound RPC payloads, malformed inputs, secret-header isolation, prompt safety instructions, role/session checks, idempotency, credit exhaustion, reserve-before-provider ordering, success settlement before response, provider timeout/failure release, expired leases, release failure, durable entitlement snapshot fail-closed behavior, audited consent gating, and suppression of uncommitted output.
- The harness is not the Node `node --test` runner and does not execute PostgreSQL. The full Node suite, Worker runtime, migration execution and database concurrency remain unverified.
- Static source checks confirmed the new production modules contain no Node built-in imports, no Render origin, no API-key logging and no route-registration change.


## 2026-11-27 Worker registration and durable entitlement increment

- `POST /api/ai/generate` is now registered in `worker.js` through the Platform Foundation route registry. The route is always claimed by the Worker; if its feature flag or any required binding is absent it returns 503 before the legacy proxy, and unsupported methods return 405.
- Required bindings/flags: `RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED=true`, `RECRUITOS_WORKER_AI_CONSENT_ENABLED=true`, `RECRUITOS_WORKER_AI_BILLING_RPC_VERSION=20261127170000`, and the `GEMINI_API_KEY` Cloudflare Worker secret. Secret values are never returned or logged.
- `aiGovernanceRepository.js` reads only durable plan-versioned snapshots and requires an explicit, current external-AI consent record for the workspace or every referenced candidate. It writes a metadata-only immutable AI processing audit event before Gemini is called. No consent records are seeded.
- The draft billing migration creates plan-versioned snapshots and adds snapshot ID/plan version to reservations. It also drafts atomic trial, free-plan, cancellation, lifecycle reconciliation and idempotent usage-meter RPCs. It has not been applied.
- `GET /api/billing/entitlements`, `GET /api/billing/subscription`, `GET /api/billing/ai-ledger` and `POST /api/billing/subscription` now use `billingLifecycleRoutes.js` and durable RPCs behind a separate flag. The old Worker dispatch to JSON settings and isolate-local subscription queue has been removed.
- A fixed-origin sandbox-only Cashfree provider adapter and fake-fetch tests now cover order creation, webhook HMAC verification, order/payment reconciliation and duplicate-success rejection. The Worker order/webhook route handler and durable order/payment RPCs are not yet implemented, so the route remains 503/501 fail-closed. No Cashfree request was made.
- The current Supabase read-only check found 2 agencies, 7 workspace-store rows, 0 memberships, 0 durable sessions, 0 AI ledger entries and 0 private Storage objects. No client/customer data export was performed; the owner confirmed the product remains in build phase.

- `GET /api/ai/usage` is now served by the same durable entitlement repository and returns included-credit limit/usage/remaining values plus explicit pending purchased/admin bucket status. It does not read JSON settings.
