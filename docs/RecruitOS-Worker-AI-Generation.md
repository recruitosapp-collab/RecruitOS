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
- Owner-managed tenant/candidate grant and withdrawal RPCs, an append-only consent-change audit table, an internal Worker route and an owner UI are now authored in a separate default-off increment. No consent records are seeded; all Gemini calls remain denied until actual consent is explicitly recorded and verified.
- The Gemini handler is registered in the coordinated PR #139 → #157 → #160 → #164 chain behind `RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED`. All AI/billing route flags remain off. No production or Preview Worker deployment, external Gemini call, Cashfree call, payment or route-flag change was performed.

## Verification

Provider-independent Node regression tests are added for repository, route handler, provider adapter, Worker dispatch and migration source contracts. Exact committed route-handler source was also executed in an isolated V8 harness for success/settlement ordering, consent-denial release, provider-failure release and duplicate-generation rejection (4/4). Adapter/provider source checks passed (10/10), JavaScript syntax checks passed (13/13), and SQL source-contract assertions passed (8/8). Full Node tests/build/lint and actual PostgreSQL/Cloudflare runtime tests remain release gates.


## Owner-managed external-AI consent lifecycle

- `GET /api/ai/consent` and `POST /api/ai/consent` are internal owner-session routes, not Public API v1 and not API-key scopes.
- Gate: `RECRUITOS_WORKER_AI_CONSENT_ROUTES_ENABLED=true` (default off). Consent administration does not require a Gemini secret; generation still requires `GEMINI_API_KEY`.
- Only an authenticated active workspace owner can read or change tenant-level or candidate-level external-AI consent.
- Mutations require same-origin POST, explicit grant/withdraw confirmation, a matching `Idempotency-Key` header/body, a consent version and a non-PII evidence reference.
- Tenant-scoped RPCs bind to the Worker tenant, require active membership, serialize with the AI authorization lock, persist idempotent changes and append an immutable consent event. Audit events retain a SHA-256 hash of the evidence reference, not consent document content.
- Candidate grants are accepted only for a candidate UUID currently present in that tenant's workspace. AI authorization rechecks current candidate existence, so stale consent for a deleted candidate cannot authorize processing.
- The owner UI records a previously obtained consent; it does not collect consent from candidates. No consent is seeded or presumed. Gemini generation remains denied until the tenant grant and, for candidate tasks, every referenced candidate grant are active.
- Withdrawing tenant consent blocks later Gemini authorization; withdrawing candidate consent blocks tasks that reference that candidate. Existing generation audit events are append-only.
- Migration order is enforced by preflight: apply the Cashfree AI top-up schema migration `20261128040000_recruitos_cashfree_ai_credit_topups.sql` before this consent lifecycle migration. Consent route, migration and UI remain default-off/unvalidated until disposable PostgreSQL and authenticated Cloudflare staging tests pass.
- The owner UI retains the same consent mutation idempotency key after an ambiguous network/response failure for the exact same scope, candidate, action, version and evidence reference. Changing any of those inputs rotates the key; a confirmed success clears it. This prevents a retry from appending a second consent event when the first RPC committed but its response was lost.
- `src/aiConsentIdempotency.test.js` covers identical-request retry, changed-request key rotation, tenant-scope normalization and invalid-key rejection.
