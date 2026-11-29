# RecruitOS Worker-native Gemini generation and durable entitlement contract

Status: current-foundation integration branch / Draft PR. Not enabled in Production or Preview.

## Worker routes

- POST `/api/ai/gemini/generate` generates a review-first job-description draft.
- GET/POST `/api/ai/gemini/consent` reads or mutates tenant-level external-AI consent. Only the active workspace owner may use this route; the database RPC independently verifies active Owner membership and the matching owner snapshot.
- Gate: `RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED=true`. Wrangler defaults this flag to false. Disabled Gemini paths are reserved and cannot fall through to the Render proxy.
- The existing `/api/ai/generate` route remains the local Ollama/Node endpoint. The Worker does not intercept or relabel it.
- Production generation requires `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, the resolved Production tenant binding, and `GEMINI_API_KEY` as a Cloudflare Worker secret.
- Preview generation requires `RECRUITOS_PREVIEW_SUPABASE_URL`, `RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY`, `RECRUITOS_PREVIEW_TENANT_ID`, and a separate `RECRUITOS_PREVIEW_GEMINI_API_KEY` secret. A Production Gemini key in Preview is rejected; equal Preview/Production Gemini keys are rejected.
- The consent route requires the tenant-bound Supabase bindings but not a Gemini provider secret, so an owner can inspect or withdraw consent when Gemini is not configured.
- Gemini uses the fixed Google Generative Language origin and `x-goog-api-key` header. The key is never returned, logged, placed in a URL, or sent to the browser.

## Data boundary

Gemini currently accepts only a tenant-owned requirement ID. The Worker re-reads the authenticated tenant workspace and builds the prompt from that requirement's role, skills, experience, location and role description. The browser cannot submit a free-form `prompt`, candidate references, candidate IDs or replacement job-description fields. Non-owner users must also have the Requirements module; the Worker rejects requests before reading the workspace when that permission is absent. The Worker rejects obvious email/phone contact data found in the stored requirement fields.

Candidate matching, CV parsing and recruitment email generation remain local-only. They are intentionally rejected by the Gemini route until candidate prompts can be built from tenant-owned server records and tied to a verified candidate-consent workflow. This avoids letting a client label arbitrary candidate data with an unrelated consent reference.

The AIAssistant UI exposes separate Local Ollama and Gemini modes. Local tasks continue to use `/api/ai/generate`; Gemini mode is limited to job descriptions. A workspace owner must explicitly acknowledge tenant-level external processing before a Gemini request is sent. A cached `users.isOwner` value is only a UI/routing hint: when the session snapshot says owner, the Worker also calls `recruitos_assert_ai_consent_owner` before allowing owner-only consent access or the owner permission bypass. A stale owner snapshot therefore fails closed if the active `workspace_memberships.role_key` is no longer `owner`. The UI records an opaque acknowledgement reference and its hash; it does not claim that this replaces any separate customer or candidate consent evidence required by the workspace.

AI output is an editable draft. The handler does not change candidates, send email, rank/reject people, or trigger consequential workflows.

## Tenant consent lifecycle

1. The owner opens Gemini mode and reviews the external-processing notice.
2. The owner explicitly confirms grant or withdrawal. The Worker accepts only the current consent version (`recruitos-external-ai-v1`). The browser sends only the tenant scope, action, consent version, opaque acknowledgement reference and UUID idempotency key.
3. The Worker derives the actor from the authenticated session; client-supplied tenant/actor IDs are ignored.
4. `recruitos_set_ai_processing_consent` locks the tenant AI-credit/consent transaction, verifies an active `role_key='owner'` membership and the active owner snapshot, then writes the consent row and append-only event.
5. `recruitos_authorize_ai_processing` verifies the current tenant grant and writes a metadata-only generation audit event before Gemini receives the structured JD prompt.
6. Withdrawal is idempotent and blocks requests whose consent authorization runs after the withdrawal. A request already authorized before withdrawal may finish in flight; existing generated drafts are not deleted.

## Durable call order

1. Worker resolves tenant from its configured binding and validates durable session, active user and AI Assistant permission.
2. `recruitos_get_ai_credit_snapshot` returns an immutable tenant/actor/month snapshot pinned to a published plan version and subscription revision.
3. `recruitos_ai_credit_reserve_versioned` invokes the tenant-locked reservation RPC and atomically links the reservation to that snapshot.
4. `recruitos_authorize_ai_processing` verifies tenant-level external-AI consent and writes a metadata-only audit event. Candidate references are always empty for this JD-only endpoint.
5. Gemini generates the draft from server-constructed structured fields.
6. `recruitos_ai_credit_settle_versioned` commits usage before the draft is returned; provider/consent failures release the reservation.
7. `recruitos_ai_credit_refund` provides a tenant-locked, full, idempotent refund for an already committed generation. Migration `20261129194000` makes this RPC reuse the same transaction-locked active-owner assertion as consent mutations; an owner-approved refund route/UI remains a subsequent increment.

## Database dependency

Apply only in disposable PostgreSQL staging, after the current Platform Foundation and Data Migration migrations (including `20261129170000` and `20261129180000`), in this order:

1. Current tenant/session schema and `ai_credit_ledger`.
2. `20261129190000_recruitos_ai_credit_reservations.sql`.
3. `20261129191000_recruitos_ai_credit_ledger_semantics.sql`.
4. `20261129192000_recruitos_worker_ai_entitlement_consent.sql`.
5. `20261129193000_recruitos_worker_ai_tenant_consent.sql`.
6. `20261129194000_recruitos_ai_credit_refund_owner_guard.sql`.
7. `20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql`.
8. `20261129196000_recruitos_worker_billing_read_projection.sql`.
9. `20261129197000_recruitos_ai_credit_fifo_admin_adjustments.sql`.
10. `20261129198000_recruitos_cashfree_ai_credit_topups.sql`.

The migrations create proposed plans/plan_versions/subscriptions foundations, immutable AI entitlement snapshots, tenant-bound consent/audit tables, reservation-to-snapshot linkage, versioned RPC wrappers, owner-guarded refunds, subscription/Cashfree order persistence, FIFO purchased/admin credit allocations and Cashfree top-up persistence. They do not seed or publish commercial plan values. Without a published plan version/subscription and explicit tenant consent, AI generation fails closed.

## Subscription, FIFO credits and Cashfree persistence

The current billing foundation is database/RPC work only; no Cashfree provider request or payment is performed by this branch.

- `recruitos_assert_subscription_owner` delegates to `recruitos_assert_ai_consent_owner`, so subscription, billing and owner credit-adjustment mutations require the current active `role_key='owner'` membership and owner snapshot under the transaction-held membership lock.
- Trial start, cancellation, free-plan switching, order-intent creation, provider-order attachment, payment-event application and expiry reconciliation use tenant-scoped service-role RPCs and tenant advisory locks. Mutation idempotency is keyed by tenant and request/event key.
- Cashfree subscription order amounts are read from a published immutable plan version; the client cannot supply an amount. Order intents and webhook event history are RLS-forced, direct table grants are revoked, and audit history is append-only.
- Billing read is a tenant-locked, owner-authorized projection. It is read-only and reports subscription, plan, included-credit, purchased/admin-lot and ledger balances.
- FIFO reservations consume included credits first, then purchased lots, then admin lots. Purchased/admin grants require explicit future expiry. Each reservation allocation is linked to one exact grant ledger row through composite tenant foreign keys; legacy unlinked usage makes the affected lot bucket fail closed until reconciled.
- Cashfree AI top-up package versions are immutable after publication. No package price or credit quantity is seeded. A top-up intent requires an eligible subscription and derives INR amount, credit quantity and validity only from a published package version. A verified payment event grants one expiring purchased ledger lot and is protected by tenant-scoped idempotency.
- The Worker must verify Cashfree webhook signatures against the raw request before calling order-resolution or payment-application RPCs; the database stores a payload hash and event metadata, not the raw webhook body or secrets.
- The current Node/Render fallback already has an explicit sandbox-only Cashfree gateway guard. **Worker-native Cashfree checkout/webhook routes are not yet implemented in this branch**; the SQL lifecycle is not a claim that checkout is live.

## Current gates

- Gemini secrets were not read or modified. No secret values are included in this branch.
- No disposable PostgreSQL database was used. These migrations have not been applied to any connected database.
- No Production or Preview Worker deployment, external Gemini call, Cashfree call, payment, or secret change is part of this PR. The route flag remains false by default.
- The current integration branch has not completed a full Node test run, Vite build, lint, or PostgreSQL replay/rollback because repository CI jobs are failing before execution steps are created. These remain release gates.
