# RecruitOS Worker-native AI generation and durable entitlement contract

Status: implementation branch / Draft PR. Not enabled in production.

## Worker route

- POST /api/ai/generate is registered by the Platform Foundation child integration.
- Gate: RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED=true.
- Required bindings: SUPABASE_URL, SUPABASE_SECRET_KEY, resolved tenant binding, and GEMINI_API_KEY as a Cloudflare Worker secret.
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

Apply only in disposable PostgreSQL staging, in this order:
1. Current tenant/session schema and ai_credit_ledger.
2. PR #118 durable reservation migration.
3. PR #132 ledger semantics migration.
4. 20261127200000_recruitos_worker_ai_entitlement_consent.sql.

The migration creates proposed plans/plan_versions/subscriptions foundations, immutable AI entitlement snapshots, tenant-bound consent/audit tables, reservation-to-snapshot linkage, versioned RPC wrappers and refund RPC. It does not seed or publish commercial plan values. Without a published plan version/subscription and explicit consent record, AI generation fails closed.

## Current gates

- The last recorded inventory in PR #135 reported `GEMINI_API_KEY` absent. Its current Worker binding-name presence was not reverified in this route-integration run; treat it as unavailable. No secret value was read or changed.
- No disposable PostgreSQL branch exists. The migration has not been applied. Reservation migrations #118/#132 are still Draft and not part of the Platform Foundation ancestry.
- No DPDP consent-grant workflow currently populates tenant_ai_processing_consents or ai_processing_consents; all Gemini calls remain denied until tenant-level approval and (for candidate tasks) per-subject consent are recorded through a reviewed workflow.
- The Gemini handler is registered in the coordinated PR #139 → #157 → #160 → #164 chain behind `RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED`. All AI/billing route flags remain off. No production or Preview Worker deployment, external Gemini call, Cashfree call, payment or route-flag change was performed.

## Verification

Provider-independent Node regression tests are added for repository, route handler, provider adapter, Worker dispatch and migration source contracts. Exact committed route-handler source was also executed in an isolated V8 harness for success/settlement ordering, consent-denial release, provider-failure release and duplicate-generation rejection (4/4). Adapter/provider source checks passed (10/10), JavaScript syntax checks passed (13/13), and SQL source-contract assertions passed (8/8). Full Node tests/build/lint and actual PostgreSQL/Cloudflare runtime tests remain release gates.
