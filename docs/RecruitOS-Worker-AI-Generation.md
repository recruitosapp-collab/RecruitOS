# RecruitOS Worker-native AI generation and durable entitlement contract

Status: current-foundation integration branch / Draft PR. Not enabled in Production or Preview.

## Worker route

- POST /api/ai/generate is registered in the current canonical Worker route registry and dispatcher.
- Gate: RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED=true; Wrangler defaults this flag to false and the route is reserved while disabled so it cannot fall through to the Render proxy.
- Production requires SUPABASE_URL, SUPABASE_SECRET_KEY, the resolved Production tenant binding, and GEMINI_API_KEY as a Cloudflare Worker secret.
- Preview requires RECRUITOS_PREVIEW_SUPABASE_URL, RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY, RECRUITOS_PREVIEW_TENANT_ID, and a separate RECRUITOS_PREVIEW_GEMINI_API_KEY secret. A Production GEMINI_API_KEY in Preview is rejected; equal Preview/Production Gemini keys are rejected.
- Gemini uses the fixed Google Generative Language origin and x-goog-api-key header. The key is never returned, logged, placed in a URL, or sent to the browser.
- AI output is an editable draft. The handler does not change candidates, send email, rank/reject people, or trigger consequential workflows.

## Durable call order

1. Worker resolves tenant from its configured binding and validates durable session, active user and AI Assistant permission.
2. recruitos_get_ai_credit_snapshot returns an immutable tenant/actor/month snapshot pinned to a published plan version and subscription revision.
3. recruitos_ai_credit_reserve_versioned invokes the existing tenant-locked reservation RPC and atomically links the reservation to that snapshot.
4. recruitos_authorize_ai_processing checks explicit tenant-level external_ai_processing consent and, for candidate tasks, per-subject consent for opaque candidate references; it writes a metadata-only audit event. Prompt/document content is not sent to the consent RPC.
5. Gemini generates a draft.
6. recruitos_ai_credit_settle_versioned commits usage before the draft is returned; provider/consent failures release the reservation.
7. recruitos_ai_credit_refund provides a tenant-locked, full, idempotent refund for an already committed generation. Owner-approved refund route/UI is a subsequent increment.

## Database dependency

Apply only in disposable PostgreSQL staging, after the current Platform Foundation and Data Migration migrations (including 20261129170000 and 20261129180000), in this order:
1. Current tenant/session schema and ai_credit_ledger.
2. 20261129190000_recruitos_ai_credit_reservations.sql.
3. 20261129191000_recruitos_ai_credit_ledger_semantics.sql.
4. 20261129192000_recruitos_worker_ai_entitlement_consent.sql.

The migration creates proposed plans/plan_versions/subscriptions foundations, immutable AI entitlement snapshots, tenant-bound consent/audit tables, reservation-to-snapshot linkage, versioned RPC wrappers and refund RPC. It does not seed or publish commercial plan values. Without a published plan version/subscription and explicit consent record, AI generation fails closed.

## Current gates

- Gemini secrets were not read or modified. No secret values are included in this branch.
- No disposable PostgreSQL database was used. These migrations have not been applied to any connected database.
- No DPDP consent-grant workflow currently populates tenant_ai_processing_consents or ai_processing_consents; all Gemini calls remain denied until tenant-level approval and (for candidate tasks) per-subject consent are recorded through a reviewed workflow.
- No Production or Preview Worker deployment, external Gemini call, Cashfree call, payment, or secret change is part of this PR. The route flag remains false by default.

## Verification

Provider-independent Node regression tests are included for the credit repository, reservation lifecycle, generation route, Gemini provider, Worker dispatch, Preview secret isolation, and migration source contracts. The current integration branch has not completed a full Node test run, Vite build, lint, or PostgreSQL replay/rollback because the repository CI jobs are currently failing before any execution steps are created. No Gemini request has been made. These checks remain release gates.
