# RecruitOS Worker-native AI generation and credit reservations

Status: implementation module and provider-independent tests added; route registration and staging rollout remain gated. Scope: `recruitosapp-collab/RecruitOS` only.

## Owner decision

New AI/billing backend work targets Cloudflare Workers + Supabase. Do not add new AI or billing features to the Render Node API. Keep the existing Render fallback until route parity and rollback are proven; this change does not alter production routing or remove Render.

## Implemented in this slice

- `worker-api/aiCreditRepository.js` binds the Supabase project origin, service-role key and normalized tenant UUID in a server-only closure.
- The repository calls only `recruitos_ai_credit_reserve` and `recruitos_ai_credit_settle_reservation`; tenant IDs in request bodies cannot override the bound tenant.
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
3. Compose `createTenantStoreRepository`, `createSessionRepository`, `createAiCreditReservationRepository`, a tenant-bound durable entitlement snapshot reader, a tenant-bound consent verifier, and `createGeminiProvider` using the same resolved tenant. Pass those dependencies to `handleAiGenerationRoute`. The entitlement reader must return an authoritative plan ID/version, included-credit limit, prior usage and enforcement flag from durable state; do not use the legacy JSON settings or browser values. The consent verifier must atomically confirm the approved external-AI purpose and append a metadata-only audit event; it must not receive prompt/document content.
4. Dispatch the native handler before the legacy proxy fallback. Once the feature flag is enabled, missing auth store, consent verifier, Gemini secret or RPC configuration must return a Worker 503; it must never fall through to Render.
5. Keep the flag off until the reservation migrations have passed disposable PostgreSQL tests and the Worker route has passed signed-in staging tests.

Do not put `GEMINI_API_KEY` in `wrangler.toml`, Git, frontend variables, build-time Vite variables, logs or browser requests. Configure it only as a Cloudflare Worker secret after owner-approved sandbox setup. The latest Cloudflare migration inventory PR #135 reported no Gemini secret binding at its inspection time; no secret was created or read in this slice.

## Existing billing/subscription gates

The current `billingReadRoutes.js` still contains isolate-local subscription serialization and JSON settings writes for trial/free-plan changes. That is not a cross-isolate durable lifecycle. Keep `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` and payment routes off until P0-3 adds durable plan-versioned subscription RPCs and concurrency/idempotency tests. This PR does not port Cashfree, checkout, refunds, subscription writes or top-up purchase.

## Release blockers / unverified

- Reservation migrations from PR #118 / PR #132 are draft and unapplied. The connected RecruitOS Supabase project is treated as shared/live; no disposable non-production PostgreSQL target is configured.
- No PostgreSQL two-session concurrency, rollback, RLS/grant runtime, or signed-in Worker staging test has been run.
- No `GEMINI_API_KEY` Worker secret was available/configured. Gemini tests use injected fake fetch and fake keys only; no Google API request was sent.
- The handler is not yet registered in `worker.js` or `routeConfig.js`; this is deliberately coordinated with Platform Foundation.
- The current candidate-consent PRs #65/#67 record consent capture/withdrawal but do not yet expose a provider-specific `external_ai_processing` verification + audit RPC or legal-approved purpose code. The consent verifier is therefore an integration blocker, not implemented by this slice.
- No durable plan-versioned AI entitlement snapshot reader exists yet. The current reservation RPC persists the monthly included-credit amount but not the plan version/snapshot ID; P0-3 must add versioned snapshot persistence and reservation/audit linkage before the AI route can be enabled.
- PDF/DOCX binary extraction, candidate document ingestion, task-specific credit rates, provider cost metering, prompt/output persistence, AI audit UI, subscription lifecycle and purchased/admin credit buckets remain separate work.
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
