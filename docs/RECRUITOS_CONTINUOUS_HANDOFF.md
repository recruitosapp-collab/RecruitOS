# RecruitOS Continuous Handoff — AI Billing & Release

Last reconciled: 2026-12-02.

## Canonical integration base

The current P0 customer-data portability chain is:

1. PR #188 — Cloudflare Platform Foundation.
2. PR #276 — atomic Data Migration owner authorization.
3. PR #277 — export snapshot consistency.
4. PR #278 — Gemini, AI credits, subscriptions and Cashfree Worker integration.
5. PR #279 — Cashfree webhook hardening.

PR #279 is the base of the billing child chain. Current AI/Billing integration parent is PR #296, branch `codex/local-ai-candidate-consent-matching-20261201-r1`, head `213a091963a38bccda174804e586a0ae304db844`. PR #299 is based on that exact head. The child chain from #279 through #291–#296 remains unmerged and Draft.

## Current child branch — PR #291

Review: https://github.com/recruitosapp-collab/RecruitOS/pull/291.  
Branch: `codex/billing-invoice-refund-registry-current-data-migration-20261201-r1`, based directly on PR #279.  
Source implementation commit: `ff81352e7a185c626a0f19a890fdfe32876283df`. PR #291 is Draft; recheck GitHub mergeability before review/merge.

This child selectively ports the existing invoice/payment registry and append-only refund ledger from the separate billing stack, then adds a read-only Cashfree order-status projection:

- `20261130180000_recruitos_billing_refund_ledger.sql`
- `20261130181000_recruitos_billing_invoice_payment_registry.sql`
- `20261201090000_recruitos_cashfree_order_status_read.sql`
- `worker-api/billingRegistryRepository.js`
- Tenant-scoped Owner-only `GET /api/billing/cashfree/orders/{order_id}`
- The order-status RPC reads subscription and AI top-up orders under the configured tenant and current Owner actor. It does not call Cashfree or mutate payment state. Only the signed payment webhook settlement RPCs can change payment state.
- The route is reserved while disabled. When enabled, order-status read needs tenant Supabase bindings but no Cashfree provider credentials. The Cashfree route flag remains default-off.

## Divergent source stack — do not merge directly

PRs #286 → #287 → #289 → #290 form a separate billing stack. PR #290 is mergeable relative to PR #289, but that stack does not include the canonical P0 Data Migration PRs #276/#277/#278/#279. Several files overlap with the canonical branch, including `src/Billing.jsx`, `worker-api/cashfreeBillingRepository.js`, `worker-api/cashfreeBillingRoutes.js`, and `worker-api/routeConfig.js`.

Do not merge PR #290 directly into the release. Treat it as a source/reference stack and selectively port unique work onto the PR #279 chain. The canonical #291–#296 child chain has selectively ported Billing read, published plans, Platform Admin workflow, invoice/payment/refund registry and Worker-native checkout/return; PR #299 adds refund webhook reconciliation. Do not re-port these changes.

Unique functionality from the separate source stack has now been selectively ported; do not re-port it:
- Durable Billing read and immutable published-plan catalogue are in the canonical PR #292 child.
- Platform Admin plan draft/validate/publish and independent business-owner approval workflow are in the canonical PR #293 child.
- Invoice/payment/refund registry read APIs and Billing UI are in the canonical PR #294 child.
- `src/Billing.jsx` now uses Worker-native Cashfree checkout and exact order-status readback; the legacy `verify_checkout` mutation is absent. Keep draft catalogues non-purchasable and the Cashfree Worker flag default-off.

The duplicate migration-version correction on the separate #289 stack renamed its Preview owner-setup reconcile migration from `20261130100000` to `20261130105000`. The canonical #279 chain did not contain that duplicate and does not need that rename.

## Refund lifecycle security gate

The Owner-only `recruitos_apply_billing_refund_event` RPC remains reserved for interactive refund actions and is not called by provider webhooks.

PR #299 adds a separate service-role-only `recruitos_reconcile_cashfree_refund_webhook` RPC and a Worker adapter for Cashfree's documented merchant-initiated refund-status envelope. It resolves exactly one tenant from persisted `order_id`, `cf_payment_id`, merchant `refund_id`, the verified Cashfree payment registry row and the submitted refund. It accepts no caller tenant or actor. Amount/currency must match the approved and submitted refund; the provider-generated `cf_refund_id` is stored separately.

Provider evidence is append-only, tenant-scoped and idempotent by SHA-256 of the verified raw webhook body. Terminal outcomes append one `refund_succeeded` or `refund_failed` event with `event_source='cashfree_webhook'` and a null human actor; the Billing UI labels provider outcomes as Cashfree. Pending statuses do not settle the refund. Opposite terminal outcomes are durably recorded as conflicts and acknowledged without provider retry. Auto-refund webhooks are validated and acknowledged as ignored because they do not carry the merchant refund identity required by the invoice refund ledger. Pending provider evidence and conflict outcomes are not yet exposed in the tenant Billing UI or Platform Admin reconciliation queue; they remain in the restricted provider evidence table for a later read-only, tenant-authorized projection.

The official Cashfree refund envelope, field mapping, status set and raw-body signature contract were checked on 2026-12-01; see `docs/RecruitOS-Cashfree-Refund-Reconciliation.md`. The Worker route remains feature-flagged off. The existing Node webhook fallback is unchanged, so do not claim the new refund reconciliation is active in any deployed runtime.

The new source-only dual-control migration `20261201140000_recruitos_billing_refund_dual_control.sql` adds a database BEFORE INSERT trigger: requester and approver must be different actors, and only the approving Owner may append `refund_submitted`. The trigger is tenant/invoice/payment/refund scoped and applies below the Worker layer. Existing history is not rewritten; the read-only postflight reports historical violations. Historical same-actor approvals remain append-only and their approved amounts remain reserved; do not auto-submit or silently release them. Any remediation requires a separately reviewed, auditable finance decision. Refund initiation remains unimplemented pending disposable-PostgreSQL replay, verified payment-registry write mapping and sandbox-only provider submission. No provider request has been made.

## Other existing work to reconcile

- PR #295 is the current canonical Node/Ollama durable reservation port. PR #257/#256 are divergent source branches; do not merge them wholesale. PR #248 is superseded unless a unique change is found.
- PR #296 adds separate candidate AI-processing consent, local Ollama CV analysis and server-built candidate matching. It is Draft and still needs actual Node tests/build/lint and PostgreSQL/tenant validation.
- The existing Interviews module schedules Video/Phone/In-person meetings only. It does not provide recording, transcription, voice analysis or candidate-facing recording consent. Do not infer consent from an interview type or scheduled meeting.
- PRs #297/#298 are separate interview UI work; inspect their exact base and changes before any selective integration. Do not create duplicate interview scheduling flows.

## Safety and release gates

- No Production or shared Preview database migration has been applied.
- Stable Preview shares Supabase with Production. Do not run write-capable E2E or enable DB-writing Worker routes until genuine Preview database isolation and tenant isolation are proven.
- No Cashfree/Gemini provider request or real payment has been made.
- No secret values, Production Worker/DNS changes, paid resources or deployments.
- Focused source-contract checks are not full Node tests. Full Node tests, Vite build, oxlint, disposable PostgreSQL chronological replay/rollback and isolated Preview acceptance remain required.

## Next priorities

1. Run the authored Cashfree refund webhook, repository, migration and Billing projection tests in a complete local checkout; then run the full Node suite, Vite build and oxlint.
2. Replay the complete migration chain chronologically in disposable PostgreSQL and verify grants, RLS, append-only triggers, refund-state idempotency and two-tenant ambiguity handling.
3. Complete the invoice/payment registry write/reconciliation flow so `provider_order_reference` is Cashfree merchant `order_id`, `payment_reference` is `cf_payment_id`, and submitted refund `provider_refund_id` is merchant `refund_id`.
4. Add a tenant-authorized read-only provider-event/conflict projection in Billing or Platform Admin; pending/conflict evidence is currently restricted to the RPC and not visible in the UI. Add a safe Cashfree Get Refund reconciliation path for unmatched/late events.
5. Implement the sandbox-only refund initiation route on the enforced two-Owner policy, after payment-registry mapping and disposable-PostgreSQL validation. Cashfree Create Refund requires the same stable merchant refund ID and UUID `x-idempotency-key` on retries; enforce the documented six-month window.
6. Build candidate-facing voice/video recording and transcription consent, evidence, withdrawal and retention before adding any recording/AI interview route.
7. Validate PR #295/#296 Node/Ollama reserve/settle/release and consent flows with concurrent two-tenant tests.
8. Keep all Worker flags default-off and do not enable shared Preview writes; only consider isolated Preview acceptance after genuine Supabase isolation is evidenced.


## Canonical billing-read and published plan catalogue port (2026-12-01)

Current branch: `codex/billing-durable-read-plan-catalogue-current-data-migration-20261201-r1`

Parent: PR #291 head `b37bdc01140b44876ad6fb7f690e7ad535f2d995` (canonical child of PR #279). Source implementation selectively reconciled from PR #287; no separate billing branch was merged wholesale.

### Implemented in this successor

- Added the tenant-bound `billing-read` Worker route family for `GET /api/billing/entitlements`, `GET/POST /api/billing/subscription`, and `GET/POST /api/billing/ai-ledger`.
- Added `handleBillingReadRoute` dispatch using the current tenant-pinned AI credit repository and the environment-specific Cashfree sandbox provider. Billing reads do not require Cashfree secrets; checkout availability remains false unless the provider is explicitly ready in sandbox mode.
- Added durable `recruitos_billing_read` and `recruitos_billing_plan_catalogue_read` repository projections. Subscription expiry is reconciled before reads; AI ledger reads are bounded and preserve the existing balance-summary response contract.
- Added the immutable published-plan catalogue migration at `20261130160000_recruitos_billing_published_plan_catalogue.sql`. It follows the canonical AI/subscription migrations and precedes PR #291's `20261130180000` refund ledger migration. Publication metadata defaults off; no plans, prices, credit quantities or approvals are seeded.
- Published plan versions are immutable. Trial and Free-plan RPCs independently enforce public/effective/published plan rules and tenant-scoped idempotency.
- Replaced the legacy Billing `verify_checkout` mutation with read-only exact Cashfree order-status lookup from PR #291. The UI only reports payment confirmation when the persisted order projection says `paid` and `paymentAuthority=signed_webhook_projection`.
- Added the `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` flag, default false. GET reads retain the explicit legacy fallback while disabled; AI ledger adjustment POST remains Worker-reserved and fails closed while disabled.

### Validation and release gates

- Added the reviewed repository, Worker-route, billing projection and route-registry regression suites from PR #287; added route-config coverage for method-aware disabled reservation.
- Source-level integration checks were performed before commit. The repository Node test runner, Vite build, oxlint, PostgreSQL replay/rollback and authenticated Preview E2E have not been executed in this run.
- No SQL migration was applied. Stable Preview shares Supabase with Production; no write-capable Preview test or DB-writing deployment is permitted until a genuinely isolated Preview Supabase project and distinct tenant are proven.
- All billing, Cashfree, Gemini and Data Migration Worker flags remain default-off. No provider request, payment, secret change, Production/Preview mutation or deployment occurred.

### Next work

1. Validate PR #299's service-role Cashfree refund reconciliation RPC in disposable PostgreSQL; keep the Worker route default-off.
2. Complete invoice creation and verified Cashfree payment registration against the immutable registry; the read-only invoice/payment/refund UI is already present.
3. Add a tenant-authorized read-only provider-event/conflict projection and safe Cashfree Get Refund reconciliation for unmatched/late events.
4. Run actual Node tests/build/lint and chronological disposable-PostgreSQL replay/rollback before any merge or deployment.


## Canonical Platform Admin plan catalogue workflow port (2026-12-01)

Current branch: `codex/platform-admin-plan-catalogue-current-data-migration-20261201-r2`

Parent: PR #292 head `428c88b400226259b1410441e3fd55788a85eb18`; PR #292 itself is based on the canonical invoice/refund chain in PR #291. This selectively ports PR #289's Platform Admin plan catalogue workflow without importing its divergent preview-migration rename.

### Implemented

- Added the global Platform Admin plan draft/list/validate/publish API and repository to the canonical Worker branch.
- Added the Admin plan catalogue UI with integer-paise pricing, immutable version selection, optimistic `draft_revision`, validation feedback, and explicit approval-record reference at publish time.
- Added migration `20261130170000_recruitos_platform_admin_plan_catalogue_workflow.sql` after the published-plan catalogue migration `20261130160000` and before PR #291's refund/invoice migrations `20261130180000` and `20261130181000`.
- Added server-only idempotency records, active platform-admin checks, exact commercial-terms snapshots and one-use business-owner approval records.
- No HTTP endpoint creates approvers or approval records. Publication requires an active allowlisted business owner distinct from the publishing platform admin, a fresh approval (maximum 90 days), exact terms match, evidence digest, and one-use consumption in the same transaction.
- Added the Platform Admin Worker route group and dispatch. Only `/api/platform-admin/plan-catalogue` paths are reserved while the route flag is disabled; existing workspace-admin paths retain the explicit legacy rollback route. The Worker flag is default false.
- Omitted PR #289's rename of `20261130100000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`: that file is absent from this canonical PR #292 base, so the rename is unnecessary and would add unrelated migration churn.

### Validation and safety

- Added the migration, repository, route and UI regression tests from PR #289, plus the existing Platform Admin workspace repository and route suites that were present on the source branch but absent from the canonical PR #292 chain.
- Static integration checks confirmed the route registry, Worker dispatch, default-off flag, independent approval gate and migration ordering.
- Actual Node tests, Vite build, oxlint and disposable-PostgreSQL replay/rollback have not been executed in this run.
- No approver or approval rows were seeded or provisioned. No plan prices, limits or AI credit quantities were published.
- No migration was applied. No Production or shared-Preview data was modified. No write-capable Preview E2E or deployment occurred. No secrets, payments, DNS or paid resources were touched.

### Next work

1. Validate PR #299's service-role Cashfree refund reconciliation RPC in disposable PostgreSQL; keep the Worker route default-off.
2. Complete invoice creation and verified Cashfree payment registration against the immutable registry; the read-only invoice/payment/refund UI is already present.
3. Run the PR #295 Node/Ollama reservation and PR #296 CV/matching consent tests; then design candidate-facing voice/video recording and transcription consent.
4. Run actual local Node tests/build/lint and chronological disposable-PostgreSQL replay/rollback before merge or deployment. Stable Preview remains read-only until separate Supabase and tenant isolation are proven.


## Billing invoice/payment/refund registry read UI (2026-12-01)

Current branch: `codex/billing-invoice-registry-read-ui-current-data-migration-20261201-r1`

Parent: PR #293 head `9a89195a7f6a0d357433ae99474c4fec6afd0a5a`; this successor is based on the canonical chain through PR #293.

### Implemented

- Added tenant-pinned `listInvoices` and `listInvoiceRefundEvents` repository reads. Every REST read includes the configured tenant UUID and invoice UUID; page limits are bounded and cross-tenant rows are rejected.
- Added Owner-only `GET /api/billing/invoices` and `GET /api/billing/invoices/:invoiceId` to the existing `billing-read` Worker family.
- Invoice detail returns the immutable invoice snapshot, verified payment summary and refund event history. The public projection omits tenant IDs, actor IDs, provider payment/order/refund references, provider idempotency keys and approval references.
- Billing UI now displays issued invoices, payment amounts and refund history from the immutable registry. Older settings-based invoice records remain in a separate, explicitly unreconciled legacy section. Reads are skipped for non-Owners; the Worker still rechecks current database Owner membership.
- Fixed a runtime bug in the billing entitlements route: `settings` and `billing` were declared inside the subscription branch but referenced by the entitlements branch. The entitlements branch now loads its own scoped settings snapshot.
- Added three repository tests, five billing-route tests, route-config method/UUID tests and the read-only Billing UI path; no schema migration was needed. 18/18 focused source-contract checks passed.
- No local RecruitOS checkout is mounted in this execution environment, so the actual Node test runner, Vite build and oxlint could not be run. Disposable PostgreSQL replay/rollback also remains pending.

### Refund webhook boundary

- At the PR #293 checkpoint, the Worker webhook accepted only `PAYMENT_SUCCESS`, `PAYMENT_FAILED` and `PAYMENT_USER_DROPPED`; refund events were rejected.
- PR #299 adds the separate Worker `REFUND_STATUS_WEBHOOK` path and service-role-only reconciliation RPC after checking Cashfree's current official refund envelope, statuses, raw-body signature contract and payload-hash replay key.
- The Owner-only `recruitos_apply_billing_refund_event` RPC is never called from an asynchronous provider webhook.
- The legacy Node webhook fallback is unchanged while the Worker Cashfree flag remains off. The new refund reconciliation is not active in any deployed runtime.

### Validation and safety

- Added three repository tests, five billing-route tests and invoice-route method/UUID assertions. 18/18 focused source-contract checks passed.
- No local RecruitOS checkout is mounted in this execution environment, so the Node test runner, Vite build and oxlint were not executed. Disposable PostgreSQL replay/rollback also remains pending.
- No migration was applied; no Production or shared-Preview data was modified. No write-capable Preview E2E, deployment, secret change, Cashfree/Gemini request or payment occurred.
- Billing, Platform Admin, Gemini, Cashfree and Data Migration Worker flags remain default-off.

### Next

1. Run the focused billing registry, Cashfree refund webhook/repository/migration and route-config Node tests locally, then full test/build/lint.
2. Reconcile invoice creation and verified Cashfree payment registration to the immutable invoice registry without allowing client-supplied amounts or payment claims.
3. Validate PR #299's refund reconciliation migration and RPC in disposable PostgreSQL, including duplicate, stale, contradictory-terminal and two-tenant ambiguity cases.
4. Continue candidate-facing voice/video recording and transcription consent, evidence, withdrawal and retention after PR #295/#296 AI credit and consent tests pass.


## Node/Ollama durable AI credit reservations — current billing chain (2026-12-01)

Current branch: `codex/node-ai-credit-reservations-current-billing-registry-20261201-r1`

Parent: PR #294 head `6ec1a1e69db53757f7242618708b67b0683ad213`. This is a selective port of PR #257's Node reservation work; the older PR's migrations were not copied because the canonical billing chain already contains the later reservation and FIFO migrations.

### Implemented

- Node cloud-backed AI generation now uses the existing `recruitos_ai_credit_reserve` and `recruitos_ai_credit_settle_reservation` RPC pair through a tenant-pinned reservation client.
- The configured tenant is captured once from `RECRUITOS_TENANT_ID`; every cloud-backed process, including non-production Preview/staging, must provide an explicit valid UUID. Only local-file development may use the fixture tenant.
- The authenticated actor must be a UUID before the reservation RPC is called.
- Matching `Idempotency-Key` header and body keys are enforced. Conflicting values reject before model execution; duplicate in-flight or terminal generations return HTTP 409 before a second Ollama call.
- Reservation is created before the local Ollama provider call, successful output is returned only after durable settlement, and provider/generation failure releases the same reservation.
- Explicit unlimited entitlement `null` is preserved. Current FIFO reservation buckets `included`, `purchased`, `admin` and `unmetered` are accepted.
- The retired post-generation-only `recruitos_ai_credit_record_usage` cloud path is removed from the Node flow.
- Added focused reservation-client, cloud-tenant-binding, tenant-configuration and route-order regression tests plus the Node reservation lifecycle guide.

### Validation and safety

- The existing canonical migrations `20261129190000` (reservation RPCs), `20261129191000` (ledger semantics) and `20261129197000` (FIFO allocations) are reused; no duplicate migration was added.
- Source-contract checks are performed after the branch is written. No local RecruitOS checkout is mounted here, so actual Node tests, Vite build and oxlint cannot be executed in this run.
- No migration was applied. No Production or shared-Preview data was read, copied or mutated. No Ollama/Gemini request, Cashfree request/payment, deployment, secret change, DNS change or paid resource was used.
- Cloud-backed Node startup now fails closed when `RECRUITOS_TENANT_ID` is missing or invalid. Configure a distinct, verified tenant UUID for each isolated Node process before any deployment.

### Next

1. Execute `node --test server/aiCreditReservationClient.test.js server/aiCreditCloudIntegration.test.js server/tenantIsolation.test.js server/cloudStoreTenantBinding.test.js` in a complete local checkout.
2. Run the full Node test suite, Vite build and oxlint, then replay the existing reservation/FIFO migrations in disposable PostgreSQL with concurrent-generation and two-tenant checks.
3. Run PR #295/#296 AI credit and CV/matching consent tests; PR #299 now contains the Worker refund adapter/RPC but remains default-off pending PostgreSQL validation and isolated Preview proof. Then build candidate-facing voice/video recording and transcription consent.
4. Keep all Node, Worker and billing flags disabled until isolated database and release gates are evidenced.


### Latest execution evidence — 2026-12-01

- Current branch head: `3b4e6f0449f18713997456599de620662ccadae7`; parent release branch is PR #294 head `6ec1a1e69db53757f7242618708b67b0683ad213`.
- Branch comparison: 10 commits ahead, 0 behind the exact PR #294 head.
- Focused source-contract review: 15/15 checks passed for explicit cloud tenant binding, reservation RPC wiring, retirement of the post-generation-only RPC, reserve-before-Ollama ordering, duplicate rejection, header/body idempotency, success settlement, failure release, actor UUID validation, unlimited-entitlement null preservation, FIFO bucket compatibility, test presence and handoff state.
- These are source-contract checks only. A local RecruitOS checkout is not mounted, so the actual Node test runner, Vite build and oxlint were not executed. Disposable PostgreSQL replay/rollback and concurrent multi-instance tests remain pending.
- No additional SQL migration was copied: the canonical chain already includes `20261129190000`, `20261129191000` and `20261129197000`. No migration was applied.
- No Preview deployment or write-capable E2E was performed. The current shared Preview/Supabase boundary remains unproven; all feature flags stay unchanged/default-off.
- No provider request, payment, secret/DNS change, Production/Preview mutation or paid resource was used.

User-only prerequisite before any cloud-backed Node deployment: set a distinct, verified `RECRUITOS_TENANT_ID` for that isolated process. Do not reuse a shared Preview tenant or fall back to the local fixture.

Next: run the focused Node tests and full build/lint in a complete checkout; then disposable PostgreSQL replay/rollback and concurrent two-tenant reservation tests. PR #299 has now added the Cashfree refund adapter/RPC after official contract review, but it remains default-off and is not active in any deployed runtime. Continue voice/video consent only after the CV/matching and credit-ledger tests pass.


## Consent-gated local AI CV analysis and candidate matching (2026-12-01)

Current branch: `codex/local-ai-candidate-consent-matching-20261201-r1`

Parent: PR #295 head `1fc437c1241beaef879b36812bbb5f39a352e031`. This is a separate Draft successor; it does not modify the PR #295 Node reservation implementation.

### Implemented

- Added separate `aiProcessingConsentStatus`, `aiProcessingConsentDate`, `aiProcessingConsentEvidenceRef` and withdrawal timestamp fields on candidate records.
- Only the workspace Owner can capture/change AI-processing consent. Authorized Candidate-module editors can withdraw. Non-Owner workspace responses expose only evidence-reference presence, not the reference itself.
- General-consent withdrawal also withdraws AI-processing consent; resetting general consent clears the AI consent so it cannot silently reactivate.
- Local AI matching now sends only tenant-workspace requirement/candidate IDs. The server constructs the prompt, rechecks current general and AI consent, requires an evidence reference, enforces an active requirement and a 50-candidate limit, and excludes candidate name, email, phone, compensation and CV text.
- Contact-like patterns in candidate profile fields are redacted. The prompt treats candidate fields as untrusted and forbids automated hiring decisions.
- CV parsing requires a selected tenant candidate with current consent and sends CV text only to local Ollama (maximum 80,000 characters). Gemini remains restricted to job-description drafts.
- A `processing_started` audit event is persisted before local model execution. If audit persistence fails, the reservation is released and the model is not called. Audit events contain no prompt or CV text.
- Existing PR #295 durable reservation RPCs remain in the path: reserve before Ollama, settle after successful generation, release on failure.
- Added unit, route-contract and consent-access tests, plus `docs/RecruitOS-AI-Candidate-Processing-Consent.md`.

### Validation and safety

- Source-contract review covers server-side workspace resolution, consent checks, Owner-only capture, non-Owner withdrawal, evidence-reference masking, prompt minimization, local-only CV processing, audit-before-model ordering and durable reservation order.
- The actual Node test runner, Vite build and oxlint were not run because no local RecruitOS checkout is mounted. Disposable PostgreSQL and isolated Preview E2E remain pending.
- No SQL migration was added or applied. No Worker route or flag was changed. No Production or shared-Preview data was read, copied or mutated. No provider request, payment, deployment, secret/DNS change or paid resource was used.
- The evidence reference is a manual owner-recorded reference; this is not a candidate self-service signed-consent portal or cryptographic signature verification.
- The existing Interviews module only schedules Video/Phone/In-person interviews. No voice/video recording, voice analysis or transcription route was found or added.

### Next

1. Run the new candidate AI consent/processing tests and the existing Node durable reservation tests in a complete local checkout; then full test/build/lint.
2. Validate the now-implemented Cashfree refund webhook adapter/RPC in disposable PostgreSQL; the official provider contract has been checked, but the Worker route remains default-off and no deployed runtime uses it yet.
3. Design separate candidate-facing voice/video recording and transcription consent before adding any recording/AI interview routes. Do not infer consent from interview type or meeting scheduling.
4. Keep cloud-backed Node deployment blocked until a distinct, verified tenant is configured; keep shared Preview read-only until separate Supabase isolation is proven.


### Final verification — candidate AI consent batch (2026-12-01)

- Code branch head before this handoff-only commit: `92d5bada`; base PR #295 remains `1fc437c1241beaef879b36812bbb5f39a352e031`.
- Pure helper execution in the available V8 harness: 20/20 checks passed against the fetched shared consent, candidate-processing and access-control source. This is not the Node test runner.
- Route/UI/Worker configuration source-contract review: 13/13 checks passed. Match and CV branches send IDs/text rather than client-built prompts; the server rebuilds prompts from the tenant workspace, rejects client prompts, persists consent audit before Ollama, and retains the durable reservation/release path.
- The added Node tests are authored but not executed: `server/aiCandidateProcessing.test.js`, `server/aiCandidateProcessingRoute.test.js`, `server/candidateAiConsentAccess.test.js`. Existing Node reservation tests also remain unexecuted. No local repository checkout is mounted; full Node tests, Vite build and oxlint remain pending.
- No Worker files changed. The existing Data Migration, Gemini, Platform Admin, Billing Read and Cashfree Worker flags were checked and remain `false` in `wrangler.jsonc`.
- No Preview deployment, Worker smoke test, database write or write-capable E2E was performed. No SQL migration was added/applied and no provider request/payment was made.
- PR #295 is still `open`, Draft=true, mergeable=true. This candidate-consent batch is a separate successor branch and should remain Draft pending local test/build/lint.

User-only action: the workspace Owner must record candidate AI consent only after explicit candidate agreement and retain the referenced evidence. RecruitOS stores the reference but does not verify a digital signature. Before cloud-backed Node deployment, configure a distinct verified `RECRUITOS_TENANT_ID`; do not enable shared Preview writes.



## Cashfree refund webhook reconciliation batch (2026-12-01)

Branch: `codex/cashfree-refund-webhook-reconciliation-current-billing-20261201-r1`  
Parent: PR #296 head `213a091963a38bccda174804e586a0ae304db844`.  
PR: https://github.com/recruitosapp-collab/RecruitOS/pull/299 (Draft; keep unmerged pending validation).

### Implemented

- Added `worker-api/cashfreeRefundWebhook.js` to validate Cashfree's documented `REFUND_STATUS_WEBHOOK` envelope, merchant refund type, order/payment/refund references, integer-paise amount, INR currency, status and timestamp.
- Reused the existing raw-body Cashfree signature verifier before JSON parsing. The route hashes the exact verified raw body and calls the new repository adapter; no tenant or actor is accepted from the webhook.
- Added migration `20261201100000_recruitos_cashfree_refund_webhook_reconciliation.sql` with an append-only `billing_refund_provider_events` table, RLS/forced RLS, no direct table grants (including service_role), append-only trigger and service-role-only `recruitos_reconcile_cashfree_refund_webhook` RPC.
- The RPC resolves exactly one tenant using Cashfree merchant order ID, `cf_payment_id`, merchant `refund_id`, the persisted Cashfree payment registry row and the submitted refund event. It verifies amount/currency and approved request history. It accepts no `p_tenant_id` or `p_actor_id`.
- Provider status mapping: `SUCCESS` → `refund_succeeded`; `CANCELLED`/`REJECTED` → `refund_failed`; `PENDING`/`PENDING_APPROVAL`/`ONHOLD` → provider evidence only. Same raw payload is idempotent; stale pending events do not regress terminal state; contradictory terminal outcomes are stored as conflicts.
- Provider terminal events use `event_source='cashfree_webhook'` and a null human actor. Billing read projection and UI now distinguish Cashfree outcomes from workspace-owner events without exposing actor IDs, payment references or provider refund IDs.
- Cashfree auto-refund envelopes are validated and acknowledged as ignored. They are not attached to the manual invoice-refund ledger without a merchant refund ID and exact persisted payment mapping.
- Added read-only postflight SQL and documentation at `docs/RecruitOS-Cashfree-Refund-Reconciliation.md`.

### Verification and release gates

- Authored 13 webhook parser/route tests, 4 repository tests, 7 migration-contract tests and 1 Billing projection test. They are included by the existing `node --test server/*.test.js worker.test.js worker-api/*.test.js` script; the committed test files were not executed as a suite.
- Ran a temporary Node 22 harness against exact copies of the branch helper and repository source: `node --check` passed for both files, 6/6 helper behavior tests passed, and 2/2 repository RPC/validation checks passed. This is focused evidence, not a full checkout test run.
- Ran 22/22 source-contract checks against the current GitHub branch, covering signature-before-parse ordering, raw-body hash, no tenant/actor RPC inputs, exact provider mapping, status handling, RLS/grants, append-only evidence, Billing projection and default-off flags.
- Source review confirms the route uses the existing signature verifier, hashes the raw body, passes no tenant/actor, and remains on the existing route registry. The Worker Cashfree flag remains `false` in `wrangler.jsonc`.
- The route is not active in a deployed runtime. The existing route registry excludes the webhook path from disabled-route reservation so the legacy Node webhook fallback remains unchanged while the Worker flag is off. Do not claim invoice refund reconciliation is live.
- No full Node test suite, Vite build, oxlint, PostgreSQL replay/rollback, Preview deployment, Worker smoke test or write-capable E2E was executed. No SQL migration was applied.
- No Cashfree/Gemini provider request, payment/refund, secret/DNS change, Production/Preview mutation, deployment or paid resource was used.
- Official Cashfree refund envelope/status/signature documentation was checked on 2026-12-01 and linked in the dedicated refund reconciliation document.

### User-only prerequisites before sandbox validation

- The invoice/payment registry must contain the exact Cashfree merchant `order_id` as `provider_order_reference`, `cf_payment_id` as `payment_reference`, and the merchant `refund_id` on the `refund_submitted` event. Otherwise the webhook is acknowledged as unmatched and does not mutate another tenant.
- Configure only separate sandbox webhook settings after genuine Preview Supabase and tenant isolation are proven. Do not reuse Production Cashfree bindings or enable the route in shared Preview.
- Decide whether refund requester and approver must be different actors before exposing any refund initiation workflow.


## Owner-only Cashfree refund evidence read (2026-12-01)

Branch: codex/cashfree-refund-evidence-read-20261201-r1  
Parent: PR #299 head bbd686f57414677e79224112578f47ac83ba113e.  
PR: https://github.com/recruitosapp-collab/RecruitOS/pull/300 (Draft; GitHub currently reports mergeability=false, so do not merge). Status: source-only successor; keep Draft until local tests/build/lint and disposable PostgreSQL replay/rollback pass.

### Implemented

- Added migration 20261201110000_recruitos_cashfree_refund_evidence_read.sql with service-role-only recruitos_billing_refund_provider_evidence_read(uuid,text,integer).
- The RPC reasserts active Owner membership with recruitos_assert_subscription_owner inside the read transaction and filters by the configured tenant.
- The read projection is limited to pending/conflict provider evidence and returns invoice number, provider status, outcome, integer-paise amount, INR currency and event/received timestamps only.
- Provider order/payment/refund IDs, tenant/actor IDs, idempotency keys and raw payload hashes are not exposed. The provider evidence table keeps its existing no-direct-grants boundary.
- Added GET /api/billing/refund-reconciliation?limit=50 under the existing billing-read route group. It rejects duplicate/unknown query parameters, enforces a 1–100 bound and repeats current Owner authorization through the repository RPC.
- Added a read-only Billing attention section for pending provider statuses and conflicting terminal outcomes. It has no retry, reversal, approval or refund-initiation action.
- The new route is reserved while the billing-read Worker flag is off and therefore fails closed; the feature flag remains default-off.

### Tests authored

- worker-api/billingRefundEvidenceRead.test.js
- worker-api/billingRefundEvidenceReadRepository.test.js
- worker-api/billingRefundEvidenceReadMigration.test.js
- worker-api/billingRefundEvidenceReadRouteConfig.test.js
- worker-api/billingRefundEvidenceReadUi.test.js

These tests are authored but not yet executed by the repository Node test runner. No local checkout is mounted in this automation environment. Do not claim a full Node test, Vite build, oxlint or PostgreSQL result.

### Safety

- No migration was applied; no Production/shared-Preview data was read or changed.
- No Worker deployment, feature-flag enablement, provider request, payment/refund, secret/DNS change or paid resource was used.
- No write-capable Preview E2E was run. Stable Preview still shares Supabase with Production.
- The endpoint is read-only. Refund initiation remains blocked pending requester/approver dual-control policy and the verified invoice/payment registry lifecycle.

### Next

1. Run the five new focused Node tests and the existing Cashfree refund parser/repository/migration tests in a complete local checkout.
2. Run full Node tests, Vite build and oxlint; conserve GitHub Actions quota if the runner still returns empty steps/logs.
3. Replay migrations through 20261201110000 in disposable PostgreSQL and verify RLS/grants, Owner revocation, pending/conflict filtering, stable pagination and two-tenant isolation.
4. Reconcile invoice creation and verified Cashfree payment registration to the immutable invoice registry.
5. Continue voice/video recording and transcription consent only after AI reservation and candidate-consent test gates pass.


## Cashfree subscription tax snapshot and release-test reconciliation (2026-12-01)

Branch: codex/cashfree-subscription-tax-snapshot-20261201-r1  
Successor PR: https://github.com/recruitosapp-collab/RecruitOS/pull/301 (Draft, not merged; base is PR #300 branch at e26f497050a015421253caf7fe148d9a66b2b738).  
Head at handoff update: 5dab11b87c6d7edba36d4f2635f528557399a9f3. Status: Draft source-only work. Do not merge or deploy before the release gates below.

### Billing defect found and fixed in source

The Billing UI showed 18% GST rounded to whole INR, but the database order-intent RPC used only the published plan subtotal as the Cashfree amount. This could charge less than the UI quote. The new migration 20261201120000_recruitos_cashfree_subscription_tax_snapshot.sql:

- Adds immutable subtotal_paise, gst_amount_paise and gst_rate_basis_points to subscription order intents.
- Uses the same whole-INR rounding as the existing Billing UI: round(subtotalPaise * 18 / 10000) * 100 paise.
- Sets Cashfree amount to subtotal plus GST and constrains the arithmetic in PostgreSQL.
- Returns the tax snapshot from checkout intent, webhook resolution and Owner order-status reads.
- Validates the snapshot in the repository, Worker route and Billing UI before provider checkout or success settlement.
- Leaves AI top-up package amounts unchanged.
- Does not backfill legacy intents. Old subscription intents without a tax snapshot fail closed on idempotent retry and new PAYMENT_SUCCESS settlement. A trigger provides a database-level guard even if a route/repository check is bypassed.

### Release test fixes included

PR #300's first actual CI run executed the Node suite: 773 passed, 41 failed. The failure set included a missing Worker import for defaultRoles.js and stale workstream tests. The current successor branch:
- Adds shared/defaultRoles.js and makes the Node server and Worker AI generation route use the same canonical role definitions.
- Fixes the candidate AI consent test fixture to include the required general-consent date.
- Aligns billing lifecycle source tests with the published-plan migration and actual active/trial/grace expiry checks.
- Aligns the billing read test clock with its November 2026 ledger fixture.
- Corrects over-escaped billing projection test regexes.
- Updates AI consent scope assertions to the current tenant/candidate scope contract.
- Updates invoice/refund registry tests to the current direct-grant boundary.
- Preserves route readiness as distinct from path matching so malformed invoice paths return 404 rather than a misleading 503.

These changes are authored but have not yet been verified by a new PR workflow run. Do not report the previous PR #300 test failures as fixed until the successor CI confirms it.

### Cashfree refund reconciliation read

The preceding PR #300 adds a read-only Owner-authorized pending/conflict evidence endpoint and Billing attention section. It does not initiate, retry, approve or reverse refunds. Provider references and raw payload hashes are not exposed.

### Tests and evidence

- The PR #300 CI run had 773 passing and 41 failing tests; the successor branch contains the workstream-specific fixes listed above. New CI results are pending.
- No local RecruitOS checkout is mounted in this automation environment, so no local Node test runner, Vite build or oxlint was executed.
- The GST integer arithmetic was checked in the tool runtime against BigInt half-up rounding for representative values; this is not a substitute for repository tests.
- No disposable PostgreSQL instance is available in this run; no migration replay/rollback was executed.
- No Preview deployment or write-capable E2E occurred. Stable Preview still shares Supabase with Production.

### Remaining release blockers

1. Run the successor PR's focused Cashfree tests, full Node suite, Vite build and oxlint; conserve Actions quota and inspect actual step logs.
2. Replay all new billing migrations in disposable PostgreSQL, including legacy null-tax orders, webhook trigger rollback, RLS/grants and two-tenant isolation.
3. Reconcile signed Cashfree payment settlement to the immutable invoice/payment registry. The existing invoice/payment registry writer is Owner-authorized for manual registration and is not yet a webhook-specific idempotent writer. Do not bypass that boundary.
4. Before issuing legal SaaS invoices, obtain/verify the platform issuer legal identity, invoice numbering/financial-year policy, and required tenant bill-to profile. Do not invent legal invoice numbers, seller identity or GST details.
5. Continue voice/video recording and transcription consent only after candidate consent, credit reservation and retention test gates pass.

### Safety

- No SQL migration was applied; no Production/shared-Preview DB or customer data was changed.
- No Worker deployment, route flag enablement, DNS/secret change, provider request, payment/refund or paid resource.
- No write-capable Preview E2E. All relevant Worker feature flags remain default-off.


### Latest PR #301 workflow evidence

- PR #301 CI run #833 tested head babceab9a980cde46c59f55fe445f6f87a22cf53: npm ci succeeded; npm test executed 920 tests with 885 passing and 35 failing.
- Quality checks run #1432 also stopped at the test step. Production build and lint steps were skipped in both workflows because the test step failed.
- The prior workstream-specific failures for subscription period assertions, AI entitlement snapshot assertions, invalid-provider reservation release, billing registry grants and the new tax snapshot migration contract no longer appear in the latest failure list.
- Remaining failures are in Data Migration source/migration tests, Worker fallback/native route integration, Team read/atomic persistence, Public API migrations/inbox schema and an owner-bootstrap test syntax error. These belong to the P0 Data Migration / Platform Foundation / Public API workstreams; do not silently change them in this AI Billing workstream.
- PR #301 currently reports mergeable=true, remains Draft and unmerged. No further Actions rerun was requested.
- Latest source-only checks do not constitute a green release: full suite remains red and build/lint have not run.

The next AI Billing batch should reconcile signed Cashfree payment facts to the immutable invoice/payment registry only after the platform issuer identity, financial-year invoice-numbering policy and tenant bill-to requirements are explicitly configured. Do not invent legal invoice data. Voice/video recording and transcription consent/routes remain unimplemented.

## 2026-12-01 — Cashfree subscription payment evidence read

- Branch: `codex/cashfree-payment-evidence-read-20261201-r1`
- Review PR: [#302](https://github.com/recruitosapp-collab/RecruitOS/pull/302) (Draft, not merged; based on PR #301 head).
- Implementation commit: `784f4f4d0823ff06a8d31b58f64c6bbc78dd906b`.
- Added an Owner-only, tenant-pinned, read-only projection for signed/applied Cashfree subscription payment events that are not exactly linked to the immutable invoice/payment registry.
- Exact reconciliation requires a valid immutable 18% tax snapshot and matching Cashfree payment reference, merchant order reference, currency, paid amount and GST allocation. Missing links are surfaced as `unregistered`; mismatched records or invalid legacy tax snapshots are surfaced as `conflict`.
- Public response omits merchant order IDs, Cashfree payment IDs, tenant/actor IDs, idempotency keys, raw webhook payloads and payload hashes.
- Billing UI presents the queue as attention-only. It does not issue invoices, register payments, change subscription state or grant credits. Legal invoice numbering, issuer identity and tenant bill-to details remain prerequisites for any invoice issuance workflow.
- Added migration `20261201130000_recruitos_cashfree_payment_evidence_read.sql`, repository/route/route-config/UI tests and `docs/RecruitOS-Cashfree-Payment-Reconciliation.md`.
- Focused source-contract checks: 8/8 passed in the GitHub orchestration session. These are static/source checks only; no Node test runner, PostgreSQL replay, Vite build or oxlint was executed in this run.
- No GitHub Actions workflow was triggered. No Preview request or deployment was made. The billing-read route flag remains default-off and the route is reserved while disabled.
- No SQL migration was applied, no payment/refund/provider request was made, and no Production/Preview database, Worker, DNS, secret or paid resource was changed.

- Follow-up source review before finalizing PR #302 found that a captured-amount mismatch must remain visible even when it differs from the valid stored tax-inclusive order amount. Added a separate safe `expectedAmountPaise` projection, adjusted the Billing UI to show the mismatch, and changed the webhook-event SQL alias to `webhook_event` to avoid keyword ambiguity. This is source-reviewed only; the Node tests remain unexecuted.

### Next AI Billing & Release actions

1. Run the new focused Node tests and full test suite in an actual repository checkout; investigate the previously observed 35 unrelated Data Migration/Platform Foundation/Team/Public API failures without changing those workstreams' ownership.
2. Replay the chronological billing migration chain in disposable PostgreSQL, including the tax snapshot and payment-evidence read migrations; verify Owner revocation, grants, exact-match filtering, pagination and two-tenant isolation.
3. Reconcile Cashfree payment evidence with immutable invoice/payment records only after platform issuer identity, approved financial-year numbering and complete tenant bill-to data are available. Do not infer invoice numbers or auto-issue invoices.
4. Continue sandbox refund initiation/status reconciliation and AI voice/video interview consent/retention after the billing validation gates.
5. Keep Worker billing/Cashfree flags default-off until isolated Preview Supabase and tenant isolation are genuinely proven.

### Parent CI evidence reviewed during this run

- Inspected PR #301's actual CI run #833 logs: `npm ci` completed and the Node test suite executed 920 tests (885 passed, 35 failed).
- The failure entries surfaced in the retrieved logs are in Team atomic persistence, Worker-native route/dispatch and receiver-inbox/Public API test groups. No Billing, Cashfree or Gemini test appeared in the failure entries reviewed; the corresponding workstream tests shown in the same run passed.
- Quality run #1432 stopped at the test step; Vite build and oxlint did not execute.
- PR #302 has not had a workflow run triggered. Its 14 focused source-contract assertions across the initial implementation and follow-up review are not substitutes for Node tests or PostgreSQL execution.

### PR #302 first automatic CI result and test correction

- GitHub automatically ran RecruitOS CI #840 and Quality checks #1439 after PR creation/update.
- Actual Node suite: 934 tests, 898 passed, 36 failed. The new Cashfree payment-evidence tests were all passing except the first Owner/redaction case, whose test helper had passed a query-only path and therefore received HTTP 404. The route itself was not the cause.
- Corrected the test request to use the full `/api/billing/cashfree-payment-reconciliation?limit=25` path.
- The remaining 35 failing entries are existing Data Migration, Worker/Platform Foundation, Team and Public API/receiver-inbox groups; they remain outside this workstream's ownership.
- Quality #1439 stopped after the test step, so Vite build and oxlint were skipped. A follow-up automatic CI run is expected after the test correction; until then the PR remains unvalidated.

### PR #302 corrective CI result

- Corrective commit: `76c06b4c3ffac673b8eed4cced4a7c482e8cc593` fixes the full request path in the Owner/redaction route test.
- Automatic RecruitOS CI #841 and Quality checks #1440 completed. `npm ci` succeeded; the Node suite executed 934 tests with 899 passed and 35 failed.
- All six new Cashfree payment-evidence route tests, the repository tests, the migration contract tests and the Billing UI source tests passed in the corrective run.
- The remaining 35 failures are existing Data Migration, Worker/Platform Foundation, Team and Public API/receiver-inbox test groups; no Billing/Cashfree/Gemini failure appeared in the reviewed failure entries.
- Quality #1440 stopped after the test step. Vite build and oxlint remain unexecuted.
- No additional workflow was manually dispatched. The documentation-only update uses `[skip ci]` to conserve Actions quota.



## 2026-12-01 — Refund dual-control database guard

- Branch: `codex/cashfree-refund-dual-control-20261201-r1`, based on PR #302 head `213ef50a501b296c0d5862cfa64f4d71e3047491`.
- Added source-only migration `20261201140000_recruitos_billing_refund_dual_control.sql` with a SECURITY DEFINER, fixed-search-path BEFORE INSERT trigger on `billing_refund_events`.
- New `refund_approved` events require a requester actor different from the approving actor. New `refund_submitted` events require the submitter to be that same distinct approver. The checks are scoped by tenant, invoice, payment and refund IDs and lock the source events `FOR KEY SHARE`.
- Added `worker-api/billingRefundDualControlMigration.test.js` and read-only postflight `supabase/verification/billing_refund_dual_control_postflight.sql`. The postflight reports historical violations without mutating or rewriting records.
- Updated `docs/RecruitOS-Cashfree-Refund-Reconciliation.md` with the default policy and the verified Cashfree Create Refund contract: fixed sandbox origin, stable merchant refund ID, UUID `x-idempotency-key`, integer-paise amount and six-month age limit.
- Source-contract assertions were inspected in this run; the committed Node test file has not been executed because there is no local RecruitOS checkout/dependency tree. No PostgreSQL parser/replay or rollback was available.
- No Cashfree provider request, payment or refund was made. No route was added or enabled. No Worker deployment, SQL application, Production/shared-Preview DB change, secret/DNS change or paid resource.
- Next: validate the migration in disposable PostgreSQL; then add a default-off sandbox refund initiation route that uses the approved payment-registry identity and same idempotency key across retries. Keep the route disabled until Preview database and tenant isolation are proven.


### Refund dual-control validation evidence

- Migration commit: `ca4c99ac3f092a3f7469abd531563f4c4aa5be7d`.
- Regression test commit: `33e9ff46626171c25ff81dfcf1f008643b0932c2`.
- Read-only postflight commit: `118e8f22c54426a4b7b1056073060d0202a58814`.
- Refund documentation commit: `6c3eebb663e5cd4d2b5ec6dcc06fce8031676f33`.
- Focused temporary Node harness: `node --check` passed and `node --test` executed 4 tests, 4 passed. The harness used temporary copies of the exact committed migration and test file; it is not a full repository checkout or PostgreSQL execution.
- `package.json` confirms the new test is included by `node --test server/*.test.js worker.test.js worker-api/*.test.js`.
- `wrangler.jsonc` was inspected on this branch: Public API, Data Migration, Gemini, Platform Admin, Billing Read and Cashfree route flags are all `false`.
- No Actions rerun, PostgreSQL replay/rollback, Worker deployment, Preview request, provider request or payment was made. The final handoff-only commit uses `[skip ci]` to conserve Actions quota.

- Review PR: [#303 — Enforce two-Owner control for billing refunds](https://github.com/recruitosapp-collab/RecruitOS/pull/303), Draft and currently mergeable relative to PR #302; no workflow run or deployment was triggered for this head.


## 2026-12-01 — Default-off Cashfree refund initiation

- Branch: `codex/cashfree-refund-initiation-20261201-r1`, based on PR #303 head `739577a4f62441b26a4b53a86f0efc85770f85c1`.
- Added migration `20261201150000_recruitos_cashfree_refund_payment_context.sql` with service-role-only `recruitos_prepare_cashfree_refund`. It rechecks current tenant Owner membership, requires one exact applied signed Cashfree `PAYMENT_SUCCESS`, validates the immutable INR invoice/payment/tax snapshot, rejects cross-tenant payment/order ambiguity, enforces the six-month provider refund window using the registry `paid_at`, and atomically creates the immutable refund-account snapshot. It performs no provider request.
- Added `prepareCashfreeRefundContext` to `billingRegistryRepository.js` with strict tenant/actor/invoice binding and validation of provider references, integer-paise amounts and invoice identity.
- Added `createRefund` to `cashfreeSandboxProvider.js`. It uses the fixed sandbox origin, configured API version, integer-paise amount, a stable merchant refund ID, UUID `x-idempotency-key`, a generic non-PII note and `STANDARD` speed. It validates the response against the approved merchant order, payment, refund ID, amount, INR currency, merchant-initiated type and documented status enum.
- Added `POST /api/billing/invoices/{invoiceId}/refunds` to the existing Billing Read route family. The route requires same-origin JSON and a current workspace Owner; actions are request, independent approval and submit. The requester cannot approve. Only the approving Owner can submit. The route persists `refund_submitted` before calling the provider and reuses the internal refund UUID as the provider idempotency key on retries. It never settles success from the create response; signed refund webhook reconciliation remains authoritative. Provider references and payment IDs are not returned to the browser.
- Route remains reserved while `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=false`; no route flag or Worker configuration was enabled.
- Added tests: `worker-api/cashfreeRefundInitiation.test.js`, `cashfreeRefundProvider.test.js`, `cashfreeRefundRepository.test.js`, `cashfreeRefundInitiationMigration.test.js`, and `cashfreeRefundRouteConfig.test.js`. Updated `docs/RecruitOS-Cashfree-Refund-Reconciliation.md`.
- Official Cashfree API contract rechecked on 2026-12-01: Create Refund is `POST /pg/orders/{order_id}/refunds`, accepts a UUID `x-idempotency-key`, merchant `refund_id`, integer-paise-derived INR amount, note and speed; the provider documents a six-month transaction-age limit. Get Refund is `GET /pg/orders/{order_id}/refunds/{refund_id}`. Refund webhooks use `REFUND_STATUS_WEBHOOK` with `data.refund`; the signed webhook remains terminal authority.
- No full Node tests, Vite build, oxlint, PostgreSQL replay/rollback or GitHub Actions workflow was executed in this run. The environment has no local RecruitOS checkout/dependency tree or disposable PostgreSQL. The new test files are authored but unexecuted.
- No Preview request, deployment, SQL application, provider request, payment/refund, secret/DNS change or paid resource. Stable Preview still shares Supabase with Production.
- Remaining blockers: run the focused tests and full suite in a real checkout; replay the chronological migrations in disposable PostgreSQL; test concurrent request/approval/submission and cross-tenant ambiguity; implement a Billing UI for the three actions; add provider Get Refund status reconciliation for submitted-but-unconfirmed requests; prove Preview DB and tenant isolation before enabling the default-off route.
- User-only prerequisite: Finance must define who may request/approve refunds and how the internal approval reference is issued. This code enforces two distinct current Owners but does not validate an external finance approval system.


### Refund initiation implementation and verification — PR #304

- PR: [#304](https://github.com/recruitosapp-collab/RecruitOS/pull/304), Draft/Open, mergeable after GitHub refresh. Base is PR #303's exact head `739577a4f62441b26a4b53a86f0efc85770f85c1`; head is tracked by PR #304; 41 commits ahead, 0 behind; 12 files changed.
- The new migration was corrected to a single 244-line transaction ending at its first `commit;`. It now has two exact merchant-order UUID predicates, three row locks, a service-role-only 4-argument RPC signature and no duplicated SQL tail. Latest migration cleanup commit: `822b84004e1b96a2ef187bc5d463a4300f5303c3`.
- The requested integer-paise amount is passed into `recruitos_prepare_cashfree_refund` and rejected before the immutable refund-account insert when it exceeds the verified payment amount. The repository binds `p_tenant_id`, `p_actor_id`, `p_invoice_id` and `p_requested_amount_paise`; the browser supplies none of the provider/payment identities.
- Final isolated verification: 9/9 changed JavaScript/test files passed V8 syntax parsing; 14/14 route scenarios passed in the V8 harness; 4/4 provider V8 scenarios passed (Create/Get success, Get 404, response mismatch and transient lookup failure); 1/1 repository RPC binding, 1/1 route-config and 10/10 SQL source-contract assertions passed. These are not Node test-runner results.
- The new Node test files are authored but unexecuted. No full Node suite, Vite build, oxlint, PostgreSQL migration replay/rollback or GitHub Actions run was performed. The environment has no local RecruitOS checkout/dependency tree and no `psql`/disposable PostgreSQL instance.
- `wrangler.jsonc` still has `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=false`. No Worker deploy, Preview request, SQL apply, provider request, payment/refund, secret/DNS change or paid resource. Stable Preview still shares Supabase with Production.
- The refund route is only usable after an Owner has registered a payment row that exactly matches an applied signed Cashfree success event. Automatic signed-payment-to-invoice registry writing remains a separate blocker. Add Get Refund status reconciliation and the Billing UI before operational rollout.
- Next: execute the five new Node test files in a real checkout; run the full suite/build/lint; replay/rollback all billing/refund migrations in disposable PostgreSQL; test concurrent dual-Owner transitions and cross-tenant provider identity conflicts; then add the Billing UI. Get Refund pre-retry lookup is now implemented; provider status remains informational until the signed refund webhook records a terminal ledger event. Keep the route disabled until Preview database and tenant isolation are independently proven.
- Finance must document the two-Owner separation and approval-reference process; the code enforces distinct current Owners but does not validate an external approval system.


### Follow-up — Get Refund status before retry (PR #304)

- Added `getRefund` to the sandbox provider using Cashfree's documented `GET /pg/orders/{order_id}/refunds/{refund_id}` endpoint. The response is validated against the approved merchant order, payment, merchant refund ID, amount, INR currency, merchant-initiated type and provider status.
- The Worker now checks Get Refund whenever a `refund_submitted` event already exists. Only provider 404 permits another Create Refund call, using the same merchant refund ID and UUID idempotency key. Any other lookup failure blocks resubmission. A found provider status is returned as informational `provider_lookup`; it never appends `refund_succeeded` or `refund_failed`. The signed `REFUND_STATUS_WEBHOOK` remains terminal authority.
- Added provider tests for Get Refund success, 404 and mismatched payment; added route tests for found status (no resubmit/no settlement) and lookup failure (no resubmit).
- Commits: provider Get Refund `12d3bf32bad357c481106dee6d47a4c218eb66e9`; route retry lookup `e6d4d0cc779ee932009c3ad67ff6ec66c6f7e5ab`; route tests `c61c7be0fa192fbdbb9201d18cdfe7219430ab18`; provider tests `b996511772b1f4bffffe20e14280a14e96dd96da` and `82cf5a7a79d83afe768bf32a2c93055b997339a0`; docs `3e48c670ccda482b652b34294fca975cd3505e16`.
- Updated isolated verification: 9/9 changed JS/test files syntax-parsed; 14/14 V8 route scenarios passed; 4/4 provider V8 scenarios passed (Create/Get success, Get 404, response mismatch and transient lookup failure); 1/1 repository RPC binding, 1/1 route config and 10/10 SQL source-contract assertions passed. Still no Node test runner, full suite/build/lint, PostgreSQL replay/rollback or GitHub Actions run.
- PR #304 remains Draft/Open/mergeable and depends on PR #303. Billing Read flag remains false. No provider request, migration application, deployment, Preview write, secret change or real payment/refund.
- Remaining operational blockers: automatic signed-payment-to-invoice registry writing, Billing UI for request/approve/submit, Finance's documented two-Owner policy, real Node/PostgreSQL validation and independent Preview DB/tenant isolation.


## 2026-12-01 — Owner Billing refund workflow UI (PR #305)

- Branch: `codex/cashfree-refund-billing-ui-20261201-r1`, based on PR #304 head `674df50a92e6a34de60c21955b77fdeda0f20cd7`. This is a child of the default-off Cashfree refund initiation branch; it does not change the Worker feature flag or deploy any route.
- Added `src/billingRefundUi.js` with exact INR-to-paise parsing and a fail-closed refund workflow projection. Duplicate event types, inconsistent amounts, orphan transitions and contradictory terminal outcomes are shown as conflicts and never expose an action.
- Updated `src/Billing.jsx` with Owner-only request/approve/submit controls on an opened invoice. The UI requires complete payment/refund history and exactly one registered Cashfree payment. It preserves the same client refund UUID in component state after ambiguous request failures; the UUID is also returned in the Owner-only invoice projection so a persisted request can be resumed after refresh.
- The request form accepts only decimal INR with up to two fractional digits and a bounded reason. Approval requires an internal reference and is labelled for a different Owner. The server/database remain authoritative for actor separation, current membership, payment identity, remaining refundable balance and state transitions.
- A submitted refund exposes only a safe status-check/retry action. It reuses the same refund ID; provider Get Refund status remains informational, and the signed refund webhook is the only terminal ledger authority. Submission is disabled unless the server reports the explicit sandbox provider ready.
- Added `refundId` to the Owner invoice refund projection; actor IDs, approval references, provider IDs and provider idempotency keys remain omitted. The subscription projection now reports workflow availability separately from sandbox submission readiness.
- Added `server/billingRefundUi.test.js` (amount parsing and workflow state/conflict tests) and `worker-api/cashfreeRefundProjection.test.js` (stable refund ID privacy and readiness tests).
- Focused source-contract inspection confirmed the new route readiness fields, UUID-only refund projection, exact-decimal parser, history-completeness gate and sandbox-only submit gate. The Node test files have **not** been executed; no local RecruitOS checkout/dependency tree is available in this run.
- No GitHub Actions run was triggered; commits use `[skip ci]` to conserve quota. No Vite build, oxlint, PostgreSQL replay/rollback, Worker deploy, Preview request or write-capable E2E was run.
- `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` remains false in `wrangler.jsonc`. No SQL migration was applied, no Cashfree/Gemini request or payment/refund was made, and no Production/shared-Preview data, secrets, DNS or paid resource was changed.
- Remaining release gates: execute the new Node tests and full suite/build/lint in a real checkout; replay/rollback the full billing/refund migration chain in disposable PostgreSQL; test concurrent dual-Owner transitions, cumulative refund balance and cross-tenant identity ambiguity; prove separate Preview Supabase and tenant isolation before any write-capable Preview test or route enablement.
- User-only prerequisite: Finance must document the internal approval-reference policy and confirm the two-Owner operating procedure. The UI accepts a reference but does not verify an external approval system.


### PR #305 implementation references and source inspection

- Helper commit: `473ad779ce934865fab9f9a19a5193b4a500fe77`.
- Billing UI commit: `1d43c1d3ff9bdfa0ee22d51374c8f071740d6ada`; follow-up readiness guard: `bc8aa402f4e507e8ea32383890126ed260775afe`.
- Worker refund projection/readiness commit: `55f6c4053cea2c23f9801b5fe6ac08c9b839e2fb`.
- Helper tests: `97c78675be251067bffb1838781d2320f915a6d5`; projection/readiness tests: `281d34962f2c29222be1265a5f61de69e915bd73`.
- Handoff update before commit references: `a48cdac57c78a5171ccb233df42f59e111d12f3b`; refund runbook update: `da322c774b56e394de0c12a462a34ccef6c29e80`.
- 12/12 read-back source-contract assertions passed for decimal paise parsing, workflow conflict handling, stable retry ID, all three actions, sandbox/route readiness, complete history and single-payment gates, projection privacy, default-off Worker flag, tests and documentation. This is GitHub source inspection only, not execution of the Node tests or a syntax/build tool.


### Refund UI decimal-parser correction and executable helper verification

- The first isolated V8 execution of the exact helper source exposed a double-escaped decimal separator: whole-number amounts parsed, but valid fractional INR values were rejected. Fixed the regex in commit `4ce05af7010ed3a9da4070140eb688480088d039`.
- Re-executed the exact committed `src/billingRefundUi.js` source in an isolated V8 harness after the fix: **12/12 passed**, covering integer/one-/two-decimal INR conversion, zero/exponent/grouped/over-precision rejection, request/approval/submission/retry states, signed terminal outcome and inconsistent-amount conflict.
- This is actual execution of the pure helper source, not the repository Node test runner, React render tests, full suite, Vite build, oxlint or PostgreSQL.
- PR #305 remains Draft. Its latest helper fix is source-only and does not change route flags or perform provider/database operations.


## 2026-12-01 — Enforce webhook-only terminal refund provenance (PR #306)

- Branch: `codex/cashfree-refund-terminal-source-guard-20261201-r1`, based on PR #305 head `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
- Security review found that the generic Owner-authorized `recruitos_apply_billing_refund_event` RPC still accepted `refund_succeeded` and `refund_failed`. The table's existing actor/source check only paired `workspace_owner` with a non-null actor; it did not restrict terminal event types to the signed provider webhook. A future service-role Worker route could therefore accidentally treat a non-webhook Owner operation as a terminal provider outcome.
- Added migration `20261201160000_recruitos_billing_refund_terminal_source_guard.sql`. A database `BEFORE INSERT` trigger now requires terminal `refund_succeeded`/`refund_failed` rows to have `event_source='cashfree_webhook'`, `actor_id IS NULL`, and a non-null provider refund ID. All other refund transitions require `event_source='workspace_owner'` and a non-null actor.
- The existing signed `recruitos_reconcile_cashfree_refund_webhook` RPC already inserts terminal events with a null actor and `cashfree_webhook` source, so it remains the only accepted terminal path. The generic Owner RPC's terminal attempts now fail at the table trigger even though its legacy argument list still contains those event types.
- Added `worker-api/billingRefundTerminalSourceGuardMigration.test.js` with six source-contract tests and `supabase/verification/billing_refund_terminal_source_guard_postflight.sql`, a read-only query that reports historical provenance anomalies and whether the guard trigger is enabled. Historical rows are not rewritten.
- Commits: migration `8622a9f2576e82c69702888128dfe18d914933df`; test correction `8a59b3c7bb285ea4d418d95325750b607ea12793`; read-only postflight `49a9c70214003405b10b3bf136b48ba56935357c`. The initial test-file commit was `85214fa71538862ee85d324459aba9cb0e1aff0c` and was superseded by the corrected escaping commit.
- The test file has not been executed with the repository Node test runner because this execution has no local RecruitOS checkout/dependency tree. Source-level V8 checks and GitHub read-back are the only validation planned for this run; no PostgreSQL replay/rollback is claimed.
- PR #306 is a Draft child of PR #305. No SQL migration was applied, no Worker route/flag changed, no provider request/refund/payment occurred, and no Production/shared-Preview write, deployment, secret, DNS or paid-resource change was made.

- GitHub Actions did run automatically after PR creation: RecruitOS CI run `46655748011` and Quality checks run `46655748125`. Both executed the repository test step; the six new `billingRefundTerminalSourceGuardMigration.test.js` cases passed in both. Full suite result was **941 passed / 36 failed / 977 total**. The 36 failures are existing Data Migration, Worker/Platform Foundation, Team persistence and receiver-inbox failures; Vite build and oxlint were skipped because the test step failed. No PostgreSQL replay/rollback was run.

- Release gates remain: run the billing/refund migration chain in disposable PostgreSQL, verify that Owner RPC terminal attempts are rejected while signed webhook reconciliation succeeds, inspect the postflight historical counts, run the full Node suite/build/lint, and prove separate Preview Supabase plus tenant isolation before any write-capable Preview test or route enablement.

- The same PR #306 CI runs also reported one inherited Billing refund invoice-detail projection test failure (503 because the detail route unnecessarily required `listInvoices`). That issue is fixed separately in sibling PR #307; the fix is not included in PR #306. The other 35 full-suite failures remain outside this refund-source-guard batch.


## 2026-12-01 — Disposable local billing/refund PostgreSQL verification harness (PR #306)

- Added `.github/workflows/billing-postgres-verify.yml` to PR #306. It is **manual-only** (`workflow_dispatch`); it has no `push`, `pull_request` or scheduled trigger, so it does not consume Actions quota on every change.
- The workflow pins `supabase/setup-cli` to commit `45a513f8c64c0bc8e0e3dfe572b5c95be85f6359` (v3.0.1) and Supabase CLI `3.4.0` (released 2026-11-24). It uses the v3 service names to exclude `studio,functions,analytics,pooler,realtime,mail` while retaining `rest`, `auth` and `storage` for migration dependencies. The checked-in `supabase/config.toml` already uses the v3-compatible `[local_smtp]` section. It refuses a linked `supabase/.temp/project-ref`, clears hosted-project credentials, disables the local seed only in the ephemeral Actions checkout, starts a local Supabase stack, records local migration status, runs read-only postflight SQL, and removes local containers/volumes on exit. It contains no Supabase project ref, access token, database password or remote target.
- The manual workflow runs these read-only postflights after a fresh local migration replay: `billing_invoice_refund_registry_postflight.sql`, `cashfree_refund_webhook_postflight.sql`, `billing_refund_dual_control_postflight.sql`, `billing_refund_terminal_source_guard_postflight.sql`, and `billing_refund_release_assertions.sql`.
- Added `supabase/verification/billing_refund_release_assertions.sql`. Its single read-only query fails if the seven billing/refund tables are missing RLS/FORCE RLS, any of six append-only/dual-control/provenance triggers is disabled, any of five trigger/webhook functions has the wrong security mode or an unpinned search path, any of three invoice/payment/refund webhook RPCs is not service-role-only, direct table grants are too broad, or sensitive provider-event tables allow direct service-role reads.
- Added `worker-api/billingPostgresVerificationWorkflow.test.js` with six source-contract tests. Both GitHub workflows executed the full Node test step on the earlier v2.84.2 draft and all six cases passed in both runs. After updating the workflow to CLI v3.4.0 and v3 service names, no new GitHub Actions run is associated with the current head yet.
- Additional exact-source V8 checks for the workflow, SQL assertions, v3 service exclusions and test file: **10/10 passed**. `node --check` on the current test file also passed. PyYAML 6.0.3 parsed the current workflow YAML successfully and confirmed `workflow_dispatch` only, pinned CLI 3.4.0 and seven steps. The current test file also passed `node --check`. The committed Billing refund helper/test source was also fetched and run under Node.js `v22.16.0` in an isolated temporary harness: **7/7 tests passed**.
- GitHub Actions on the pre-v3.4.0 PR #306 head `f568f8eee69caf34d5d5e66eb0db80acf79a2626`: RecruitOS CI run `46689866368` and Quality checks run `46689866409`. Both executed the full test step: **947 passed / 36 failed / 983 total**. All six new workflow-contract tests passed. One inherited Billing invoice-detail projection test still fails because PR #306 does not include sibling PR #307's detail-capability fix; the other 35 failures are in Data Migration, Worker/Platform Foundation, Team persistence and receiver-inbox. Vite build and oxlint were skipped after the test step failed.
- PR #307 latest runs `46657273516` and `46657273496`: **939 passed / 35 failed / 974 total**; its invoice-detail regression is no longer among the failures. The remaining 35 failures are outside Billing. The current PR #306 code head before this handoff-only update is `69dae043d5f83731c5c465ed14c1678c3fe76cc5` (23 commits, 8 changed files, open/Draft/mergeable); it has no associated PR workflow run. The earlier code heads `0edfe3ab92fbd2a07768585af2d6fdba04cfc857` and `9d6c4970accaf7ff5de2a76f45738a05a43052c8` also had no run. No new manual PostgreSQL workflow run was dispatched.
- The local runtime has Node.js `v22.16.0`, but no `psql`, Docker Engine or Supabase CLI. Therefore no PostgreSQL migration replay, rollback or database execution is claimed. The manual workflow is prepared but remains unexecuted; it is the next available route to validate the migrations on a disposable local Supabase stack without touching Production or shared Preview.
- PR #306 head commits added in this batch: workflow `57544c403d652274114378b7ea573ed97fd5ce74`, workflow expression corrections `61325491b939a4e748441ddbdfaa0d2212ebfc48` and `fa1059fcb5a39113f964831ec488b432b6a1a5f7`, SQL assertions `0d536bbc52490692753fc46d82dbbd4275b8bba1` and `81597d3e081f0cc0230e8a87ff3616b0fb281cbd`, and initial Node test `f568f8eee69caf34d5d5e66eb0db80acf79a2626`; CLI v3.4.0/service-name update `59c96b62c044cf83d6b029b236b5f6977b513da7`; test update `bfd612eb7185c8d639cd694580b60fbf39eb9a8f`; final test syntax correction `0edfe3ab92fbd2a07768585af2d6fdba04cfc857`; handoff/CLI v3.4.0 correction `9d6c4970accaf7ff5de2a76f45738a05a43052c8`.
- Worker configuration read from the PR #306 branch still has Public API, Data Migration, Gemini, Platform Admin, Billing Read and Cashfree route flags set to `false`. No Worker deployment, Preview deployment, SQL application, Cashfree/Gemini request, payment/refund, secret/DNS change, Production/shared-Preview write or paid resource was used.
- Remaining gates: dispatch the manual workflow only on a review-approved PR branch; inspect postflight aggregate results and correct any migration errors in a disposable database; separately design/execute real PostgreSQL behavior tests for requester/approver separation, generic-Owner terminal rejection, signed-webhook terminal acceptance, idempotent replay and cross-tenant identity ambiguity; then rerun full Node/build/lint after the other workstreams resolve their 35 failures. No rollback/down migration is currently defined, so the workflow proves fresh replay and read-only postflight, not rollback.


## Final superseding verification state — 2026-12-01

- The current manual verifier is pinned to Supabase CLI **3.4.0** and excludes only v3 service names `studio,functions,analytics,pooler,realtime,mail`; it retains local `rest`, `auth` and `storage`. The SQL assertion catalog aliases are `table_row`, `namespace_row` and `proc_row`.
- Current code head before this handoff-only update: `69dae043d5f83731c5c465ed14c1678c3fe76cc5` (23 commits, 8 files). The latest handoff-only commit before this update was `d38e8916633b0a8b1793d6a83c3c2646a7d23b30` (24 commits, 8 files). Neither has a GitHub Actions run; the prior **947 passed / 36 failed / 983 total** result is from the pre-v3.4.0 code head.
- Final verification of the current fetched sources: **10/10 V8 source-contract checks passed**; PyYAML 6.0.3 parsed the workflow YAML and confirmed manual-only trigger, pinned CLI and seven steps; `node --check` passed for the committed workflow test file; isolated Node.js 22.16.0 run of the fetched Billing refund helper/test file passed **7/7**.
- The manual PostgreSQL workflow has not been dispatched. No actual PostgreSQL migration replay, rollback, SQL execution or database behavior test is claimed. The current environment has no Docker Engine, `psql` or Supabase CLI.
- Latest PR #307 CI remains `46657273516` and `46657273496`: **939 passed / 35 failed / 974 total**, with no Billing failure in that run. The remaining 35 are outside Billing. PR #306 still has the inherited invoice-detail test failure because it does not contain PR #307's sibling fix.
- Additional final code commits after the initial verifier: SQL catalog alias correction `f1ba30f569c0368ae76ba03dc5d93d8efba54270`; v3 local-service exclusions `726215b193ad1e58ae3487636394f484c864621d`; matching Node test update `69dae043d5f83731c5c465ed14c1678c3fe76cc5`. Handoff-only commits `75a20bbc8698e39c36bc6dafdc98497c65d9caff` and `d38e8916633b0a8b1793d6a83c3c2646a7d23b30` record the intermediate verification state.
- No Production/shared-Preview database access or writes, Worker/Preview deployment, Cashfree/Gemini provider request, payment/refund, secret/DNS change or paid resource was used. Worker route flags in the branch's `wrangler.jsonc` remain false.

## 2026-12-02 — Correct PostgreSQL catalog references in billing release assertions

- Reinspection of the exact PR #306 head found that the read-only billing_refund_release_assertions.sql still contained invalid catalog identifiers despite the earlier handoff saying the aliases had been corrected: pg_catalog.pg_namespace_row, table_row.relnamespace_row and pg_catalog.to_regproc_row.
- Corrected these to the real PostgreSQL catalog relation/column and resolver names: pg_catalog.pg_namespace, table_row.relnamespace and pg_catalog.to_regprocedure. Existing pg_catalog.to_regclass calls were already correct.
- Added a regression test to worker-api/billingPostgresVerificationWorkflow.test.js that requires the canonical catalog names and rejects the invalid identifiers.
- Exact commits: SQL correction 34b70bed3733d971c4b462faad97e71218c538a0; regression test f9990c1c020f2b7e72a9940b2a7b0a82c953d1c9.
- Validation performed in this run: fetched the exact committed SQL and test source; checked replacement counts and verified no invalid identifiers remain, all expected catalog resolvers are present, and the new regression test is present. This is source-level validation only. No PostgreSQL engine/CLI is available in this execution context, so the SQL was not executed and the manual workflow was not dispatched.
- PR #306 remains Draft/open; do not merge until a disposable PostgreSQL run succeeds and the read-only postflights are reviewed. No migration was applied. No Production/shared-Preview database access or write, Worker/Preview deployment, provider request/payment/refund, secret/DNS change or paid resource was used.
- Worker configuration on this branch keeps Public API, Data Migration, Gemini, Platform Admin, Billing Read and Cashfree flags false. No live Cloudflare Worker status was queried in this run; the checked evidence is the repository configuration only.

## 2026-12-02 — Default-branch bootstrap for manual PostgreSQL verification (PR #308)

- GitHub documents that workflow_dispatch is accepted only when the workflow file exists on the repository default branch. The verifier added in PR #306 is branch-only, and the same path is absent from main, so it cannot yet be dispatched to test PR #306 before merge.
- Created PR #308 from main with the exact same manual-only .github/workflows/billing-postgres-verify.yml (commit c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d). It adds no migration, provider route, secret, or DB write capability; the selected branch is checked out by actions/checkout when the workflow is dispatched.
- PR #308 is Draft/open and mergeable. It must be reviewed and merged before the Actions UI/API can dispatch the workflow against PR #306. This merge is a user/reviewer action; no PR was merged in this run.
- After PR #308 is merged, dispatch the workflow against codex/cashfree-refund-terminal-source-guard-20261201-r1 and review migration status plus all five read-only postflight outputs. This proves fresh disposable replay only; no rollback or live Preview isolation is proven.


## 2026-12-02 — Expand billing/refund PostgreSQL release assertions

- Re-reviewed the complete canonical billing migration chain from PRs #291–#306, rather than only the newest terminal-source migration. The release assertion had omitted two real refund-account triggers: `billing_refund_accounts_append_only` and `billing_refund_accounts_source_guard`. It also omitted the trigger function `recruitos_validate_billing_refund_account_source()` and the interactive refund RPCs that prepare and append refund state.
- Expanded `supabase/verification/billing_refund_release_assertions.sql` to require all eight append-only/dual-control/provenance triggers across the seven asserted billing/refund tables, all six trigger/webhook functions with the expected SECURITY DEFINER/INVOKER mode and pinned search path, and six service-role-only invoice/payment/refund RPCs. Added explicit checks for `recruitos_register_billing_refund_account`, `recruitos_apply_billing_refund_event` and `recruitos_prepare_cashfree_refund`.
- Extended `worker-api/billingPostgresVerificationWorkflow.test.js` to require the two refund-account guards, the source-validation trigger function, the expanded inventory counts and all three interactive refund RPC signatures.
- This closes a verifier-coverage gap only; no migration or runtime implementation was changed. The SQL assertion remains one read-only query. No database was touched.
- Exact source files were fetched from branch `codex/cashfree-refund-terminal-source-guard-20261201-r1`. The in-tool source-contract checks confirmed the new trigger/function/RPC inventories and that the prior invalid PostgreSQL catalog identifiers remain absent. The repository Node test runner and PostgreSQL execution have not been run in this environment; do not treat source-contract checks as SQL compilation.
- GitHub PR #306 is still Open/Draft/Mergeable. Its current head before this batch was `9c787b304a2ef8c33538e813910057924e11a809`; the current-head PR workflow-run lookup returned no runs. PR #308 remains Open/Draft/Mergeable on `main`; it is the default-branch bootstrap required before the manual `workflow_dispatch` can run. Neither PR was merged.
- Official Supabase CLI documentation confirms `supabase start` starts the local stack and applies migrations/seed, and `supabase db query --read-only --file` is supported. The workflow disables local seed in the ephemeral checkout before startup and uses only local-target flags. References: https://supabase.com/docs/guides/local-development/cli-workflows and https://supabase.com/docs/reference/cli/supabase-db-query.
- Read-only Cloudflare inspection of the RecruitOS account: production Worker `recruitos` latest observed 100% deployment was version `825ce64e` created 2026-11-25 08:04 UTC; stable Preview Worker `recruitos-platform-preview` latest observed 100% deployment was version `73d019df` created 2026-11-30 09:17 UTC. The PR #306 and #308 Cloudflare bot comments report their builds as Skipped / Not deployed. No Worker settings were changed and no secret values were read.
- Production and stable Preview settings both point their Supabase URL bindings at the same Supabase endpoint. Preview has a separate preview-tenant binding, but its legacy `RECRUITOS_TENANT_ID` binding still matches the production tenant binding. This is not genuine database isolation and is a concrete reason to keep Billing/Cashfree writes disabled. Preview Billing, Cashfree, Gemini and Platform Admin flags were read as false; AI generation was also false. No write-capable Preview test or deployment was performed.
- Local execution environment has Node.js 22.16.0 but no Docker, PostgreSQL server/client or Supabase CLI. The manual workflow remains blocked on review/merge of PR #308; after that, dispatch it against the PR #306 branch and review all five postflight outputs. The workflow verifies fresh replay only; it does not prove rollback or Preview isolation.


### Focused Node verification follow-up — 2026-12-02

- Copied the exact fetched PR #306 workflow, expanded read-only SQL assertion and workflow-contract test file into an isolated temporary harness under `/tmp/recruitos-billing-verification`; no repository checkout or other project was used.
- Executed `node --check worker-api/billingPostgresVerificationWorkflow.test.js`: passed.
- Executed `node --test worker-api/billingPostgresVerificationWorkflow.test.js`: **8/8 passed**.
- This is the focused committed test file running against the exact fetched workflow/SQL snapshots. It is not the full RecruitOS `npm test` suite and does not execute SQL against PostgreSQL.
- Docker, PostgreSQL server/client and Supabase CLI remain unavailable locally. No database replay/rollback or workflow dispatch is claimed.


### Stable Preview route safety observation — 2026-12-02

- Read-only Cloudflare environment settings also show `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED=true` and `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED=true` on the stable Preview Worker, while its Billing Read, Cashfree, Gemini, Platform Admin and AI-generation flags are false.
- The Preview Worker still points at the same Supabase endpoint as Production and retains a legacy `RECRUITOS_TENANT_ID` binding equal to Production, despite also having a distinct `RECRUITOS_PREVIEW_TENANT_ID` binding. `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE` is true.
- This does not prove that all auth/workspace writes are isolated. Do not run write-capable E2E, enable Billing/Cashfree routes or deploy DB-writing features until the Preview tenant resolution is inspected and an independently isolated Supabase project plus tenant isolation are proven. This run made no Worker setting changes.


### Refund idempotency and webhook replay release assertions — 2026-12-02

- Extended the read-only PostgreSQL release query to verify four unique constraints covering tenant-scoped refund idempotency, transition uniqueness, sequence uniqueness and provider-evidence payload-hash idempotency.
- Added checks for both partial unique indexes that reserve one merchant provider-refund ID and one provider idempotency key per tenant/submitted refund.
- Added a catalog-backed source-contract check against `pg_get_functiondef(recruitos_reconcile_cashfree_refund_webhook)`: exact registered payment/order and merchant refund identity joins must be present; ambiguous matches must be rejected; the raw-payload SHA-256 replay key must be present.
- Added a focused regression test for the unique constraints, partial indexes and webhook identity/replay source contract. These are release assertions only; no runtime migration or webhook behavior changed.
- Source-contract checks in this run passed for the expected unique constraints, partial indexes, webhook identity/replay markers and read-only/no-DML form. The exact focused Node test file will be rerun after this commit; no PostgreSQL execution is claimed.


### Focused verifier test after idempotency/replay assertions — 2026-12-02

- Re-fetched the exact committed workflow, SQL assertion and Node test source after the idempotency/replay expansion; copied those snapshots into the same isolated temporary harness.
- `node --check worker-api/billingPostgresVerificationWorkflow.test.js`: passed.
- `node --test worker-api/billingPostgresVerificationWorkflow.test.js`: **9/9 passed**.
- The added test verifies the four tenant-scoped unique constraints, two provider refund/idempotency partial unique indexes and webhook order/payment/merchant-refund identity plus payload-hash replay source contract.
- This is a focused Node test against exact fetched source snapshots. It is not the full RecruitOS test suite and does not execute the SQL against PostgreSQL.


### Full CI result for the expanded release verifier — 2026-12-02

- Current PR #306 head at the time of the run: `0abefa20698199eb1cc69cc10996ede051a92aff`.
- RecruitOS CI run #865 (`46758755539`) and Quality checks run #1464 (`46758755560`) both completed with test-step failure. `npm ci` succeeded in both. The full test run reported **950 passed / 36 failed / 986 total**. Vite build and oxlint were skipped because the test step failed.
- One failure is Billing-related: `invoice refund projection exposes the stable refund ID but not actor or approval references` in `worker-api/cashfreeRefundProjection.test.js`. The sibling PR #307 updates this projection/test for the invoice-detail capability split, `refund_tax_reviewed` and event-source validation. PR #306 remains based on PR #305; keep the stack base unchanged and merge/reconcile sibling PR #307 into the PR #305 base before final PR #306 validation.
- The other 35 failures are outside this AI Billing & Release batch, in Data Migration, Worker/Platform Foundation, owner bootstrap, Team persistence, workspace import/export and receiver-inbox tests. The CI log also contains an existing syntax error in `worker-api/ownerBootstrapAtomicity.test.js` and an asynchronous ENOENT in `worker-api/teamAtomicPersistence.test.js`; these need their owning workstreams.
- The exact focused verifier test file still passes **9/9** in the isolated Node 22.16.0 harness. This does not replace the failing full repository suite.
- No PostgreSQL replay, rollback, Worker deployment or Preview write test was performed. PR #308 remains Open/Draft/Mergeable and must be reviewed/merged before manual workflow dispatch is available on the default branch.


### Tenant-scope release assertion extension — 2026-12-02

- Added a read-only source-contract check for the three interactive refund RPCs: refund-account registration, refund event application and Cashfree refund preparation must call the canonical subscription-owner guard with the authenticated actor and must scope their payment/invoice/refund lookups by `p_tenant_id`.
- Strengthened the webhook source-contract check to require both `billing_refund_accounts` and `billing_payments` joins to match the submitted refund's tenant, in addition to exact order/payment/merchant-refund identifiers, ambiguity rejection and payload-hash replay key.
- Added one focused Node regression test for the actor/tenant guard markers and cross-table tenant joins. This is read-only release verification; no runtime implementation changed.
- In-tool source-contract checks passed for all expected owner/tenant markers and the no-DML query form. PostgreSQL execution remains pending.


### Focused Node verification after tenant-scope assertions — 2026-12-02

- Re-fetched the exact current workflow, SQL assertion and test snapshots after adding owner/tenant source contracts.
- `node --check worker-api/billingPostgresVerificationWorkflow.test.js`: passed.
- `node --test worker-api/billingPostgresVerificationWorkflow.test.js`: **10/10 passed** in an isolated Node.js 22.16.0 harness.
- The tenth test checks the canonical owner guard for all three interactive refund RPCs, tenant-scoped invoice/payment/refund lookups and both tenant-equality joins in the signed refund webhook reconciliation function.
- The previous GitHub CI runs #865/#1464 executed the preceding nine-test version and confirmed those nine tests passed; the new tenth tenant-scope test has not yet been run in GitHub Actions. The current PR head has no verified full-suite result.


## 2026-12-02 — Reconcile refund projection fixes into PR #306

PR #306's current-head GitHub Actions runs 46759692430 (RecruitOS CI) and 46759692597 (Quality checks) completed with 950 passed / 36 failed / 986 total. The only Billing-specific failure was the invoice refund projection test: the UI projection rejected the already-supported refund_tax_reviewed event, and the invoice detail route incorrectly required the separate listInvoices capability. The other 35 failing tests are outside AI Billing (Data Migration, Worker/Platform Foundation, owner bootstrap, Team persistence, workspace import/export, receiver-inbox and fallback routing). Build and lint were skipped after the test step failed.

Selectively reconciled the exact four implementation/test files from sibling PR #307 into this PR #306 branch (same PR #305 parent; no unrelated files copied):
- src/billingRefundUi.js and server/billingRefundUi.test.js: accept refund_tax_reviewed, validate event-source provenance, and mark orphan tax-review or Owner-sourced terminal events as non-actionable conflicts.
- worker-api/billingReadRoutes.js and worker-api/cashfreeRefundProjection.test.js: separate invoice-list capability from invoice-detail capability; detail needs getInvoice, listInvoicePayments and listInvoiceRefundEvents, not listInvoices.

The exact same four-file change is present in PR #307, whose GitHub Actions runs 46657273516 and 46657273496 completed with 939 passed / 35 failed / 974 total; the invoice-detail regression was no longer in the failure list. This is existing CI evidence for the copied source snapshot, not a new CI run on the updated PR #306 head. A [skip ci] reconciliation commit was used to conserve Actions quota. Do not claim current-head full-suite success; run the focused Billing tests and full suite after the stack is ready for a deliberate verification run.

PR #307 remains open as a source/reference sibling; its code fixes are now included in PR #306. Do not merge both branches independently or duplicate these changes again.

## 2026-12-02 — Live Worker and Preview configuration recheck (read-only)

Read-only Cloudflare account inspection identified the Production Worker recruitos and stable Preview Worker recruitos-platform-preview. Latest observed deployments: Production 2026-11-25T08:04:02Z; Preview 2026-11-30T09:17:59Z. No deployment or setting change was made.

The current Worker settings expose Production SUPABASE_URL and Preview RECRUITOS_PREVIEW_SUPABASE_URL; their values compare equal. The Preview tenant binding is distinct from Production, but the legacy Preview RECRUITOS_TENANT_ID matches Production and RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true. Therefore this is not a genuinely isolated Preview database. Preview Auth, Workspace and Health route flags are true; Billing Read, Cashfree, Gemini, AI generation, Local AI compatibility, Platform Admin and Backup Read flags are false. Production has no Cashfree/Gemini route credentials in its current Worker binding inventory. Keep all DB-writing billing/AI routes disabled and do not run write-capable Preview E2E.

PR #308 remains open, Draft and mergeable; the manual verifier workflow is absent from main, so GitHub workflow dispatch is still blocked until PR #308 is reviewed/merged. This automation did not merge it. The local runtime has Node.js 22.16.0 but no Docker Engine, psql or Supabase CLI, so no PostgreSQL replay/rollback is claimed.


## 2026-12-02 — Focused local AI consent and credit reservation validation

Re-fetched exact current PR #306 branch snapshots (which include the current PR #296 AI-consent chain and PR #295 Node reservation chain) and executed focused Node.js 22.16.0 tests in isolated temporary harnesses:
- Candidate CV analysis/matching plus consent-access lifecycle: node --check passed for aiCandidateProcessing.js and candidateAiConsentAccess.js; aiCandidateProcessing.test.js + candidateAiConsentAccess.test.js: 15/15 passed. Coverage includes separate general/AI consent, evidence requirement, withdrawal, date validation, workspace-only candidate/requirement resolution, PII exclusion/redaction, duplicate IDs and bounded CV text.
- Durable Node AI credit reservation client: node --check passed; aiCreditReservationClient.test.js: 8/8 passed. Coverage includes tenant pinning, explicit unmetered entitlements, reservation idempotency/duplicate distinction, bounded counts/TTL, actor UUID validation, successful settlement, failure release and fail-closed RPC/malformed responses.
- Refund UI projection: node --check passed; server/billingRefundUi.test.js: 10/10 passed after the PR #307 projection fixes were ported into PR #306.
These are focused executions of exact fetched source snapshots in isolated Node harnesses, not the full repository test suite, Worker integration tests, Vite build, oxlint or PostgreSQL. The initial scratch check against an older PR #296 test snapshot lacked the required general consentDate fixture; the current canonical PR #306 fixture includes that date and the exact current branch test passes. No repository file was changed for these local test runs.
Source SHAs: shared/candidateAiConsent.js 9e2cf2e9cce022f33411d3e085308c23d5c0b643; server/aiCandidateProcessing.js 9fc2f5a548c80be6df07014292e45dce75956ea6; server/aiCandidateProcessing.test.js ffc25d50dbfda1afbee33c20c459374f911d69ab; server/candidateAiConsentAccess.js 81023a0d6f6680748cd3aa69a9cf28fdab221b3e; server/candidateAiConsentAccess.test.js acda9c8136d887ae7ae1046e0076c1620c596ef4; server/aiCreditReservationClient.js a7f68fedf22ded4fdaa1ebc14391f7f3e8d8b5e9; server/aiCreditReservationClient.test.js 2f9249f7291cb9c6405e438738e884ba0e8c670b; src/billingRefundUi.js bf589bd2959dc59bef711461bdd5d828aedb626f; server/billingRefundUi.test.js 540704c8d89a42bbde74d91702e63ad9c7b28a5b.


## 2026-12-02 — Extend disposable PostgreSQL release assertions to AI credits and consent

Expanded supabase/verification/billing_refund_release_assertions.sql so the existing manual disposable-Supabase workflow now verifies the AI credit ledger, reservation, entitlement, consent and Cashfree top-up foundations as well as subscription refunds:
- 14 AI credit/consent/top-up tables with expected RLS and FORCE RLS mode (the legacy ai_credit_ledger table is intentionally checked for RLS enabled without FORCE; the remaining listed tables require FORCE).
- 13 reservation/allocation/append-only/consent/top-up guard triggers, including the six append-only trigger names generated by the entitlement migration's dynamic loop.
- 16 critical AI reservation, settlement, refund, admin adjustment, versioned entitlement, consent and Cashfree top-up RPCs with expected SECURITY DEFINER/INVOKER mode and pinned search_path.
- 16 service_role-only execution grants; the RPC verifier now explicitly requires proc_row.oid is not null before privilege checks, fixing a null-ignoring bool_and gap where a missing function could otherwise be skipped.
- 15 tenant-scoped reservation, entitlement, allocation, consent, purchase and top-up idempotency constraints, plus the AI ledger tenant/idempotency unique index.
- Function-definition contracts for tenant advisory locks, generation row locking, owner-checked refunds/admin adjustments, exact tenant-scoped Cashfree top-up event identity and payload-hash replay, and AI consent owner/request-hash idempotency.
- No direct anon/authenticated table access for these AI tables; direct service_role reads remain denied on consent-event and Cashfree top-up evidence tables that explicitly revoke those grants.

Added four source-contract regression tests to worker-api/billingPostgresVerificationWorkflow.test.js. The exact updated test file passes node --check. A read-only static source audit cross-checked 14 table names, 13 trigger names (six generated by the migration loop plus seven literal triggers), 16 RPC names, 15 constraint fragments, the unique ledger index, function-existence guards and read-only SQL contract: 12/12 checks passed. This is source-level validation only; it is not PostgreSQL execution or migration replay.

The current runtime still has no Docker Engine, psql or Supabase CLI. PR #308 remains the default-branch workflow-dispatch bootstrap and is still open Draft; no workflow was dispatched, no SQL was applied, and no database/Worker was changed. Run the expanded assertion only after PR #308 is reviewed/merged and the disposable local Supabase workflow can be dispatched safely.


## 2026-12-02 — Read-only Cloudflare deployed Worker reconciliation

A fresh read-only Cloudflare API inspection was performed against the RecruitOS account. No secret values were read or returned; only binding names, boolean comparisons and code-symbol presence were inspected.

Actual services are separate:
- Production service: `recruitos` / `production`.
- Stable Preview service: `recruitos-platform-preview` / `production`. It is not the `preview` environment of the production `recruitos` service; that environment's content endpoint returns 404.

Production `recruitos` observations:
- The deployed Worker bundle is approximately 111,767 characters.
- It contains the legacy Render API origin `https://recruitos-api.onrender.com`.
- It does not contain `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED`, `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED`, `recruitos_reconcile_cashfree_refund_webhook` or `recruitos_ai_credit_reserve`.
- Its environment binding inventory has the legacy fallback-disable variable, but its boolean value is not `true`.
- No Billing/Cashfree/AI-credit route cutover is evidenced on the current Production Worker. No Production setting or deployment was changed.

Stable Preview `recruitos-platform-preview` observations:
- The deployed Worker bundle is approximately 1,493,734 characters.
- It contains Billing Read/Cashfree route groups and the AI credit reservation client, but not the Cashfree refund webhook reconciliation RPC symbol.
- Dedicated `RECRUITOS_PREVIEW_SUPABASE_URL` and `RECRUITOS_PREVIEW_TENANT_ID` bindings are present.
- The dedicated Preview Supabase URL compares equal to Production `SUPABASE_URL`; the Preview database is therefore not independently isolated.
- The dedicated Preview tenant ID compares different from Production `RECRUITOS_TENANT_ID`, and the deployed bundle includes a resolver that requires the dedicated Preview bindings and rejects a Preview/Production tenant-ID collision.
- The legacy `RECRUITOS_TENANT_ID` binding in Preview still compares equal to Production. `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE` is true. This is a required production reference, not proof of isolated database writes.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is true on Preview.
- Preview flags: Auth=true, Workspace=true, Health=true; AI Generation=false, Backup Read=false, Billing Read=false, Cashfree=false, Gemini=false, Local AI Compatibility=false, Platform Admin=false.
- The presence of a distinct tenant binding and tenant resolver is useful application-layer evidence, but it does not satisfy the explicit requirement for a separate Preview database. Do not run write-capable E2E or enable DB-writing Billing/Cashfree features.

PR/deployment evidence:
- PR #306 Worker-code snapshot inspected: `b59c6dd1c7ceb3e25c3b16644becb10b4ee5d4d9`; that commit's associated GitHub Actions workflow-run list is empty. A subsequent handoff-only documentation commit is `490c7b0d82f5562c9b61769a0133eed88985e774` (current PR head); it uses `[skip ci]` and does not change Worker code.
- Cloudflare bot comment for PR #306 reports the Worker build as Skipped / Not deployed for that head.
- PR #308 current head: `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`; Cloudflare bot also reports Skipped / Not deployed.
- PR #308 remains open Draft, mergeable, base `main`. Its workflow file is byte-identical to the manual-only workflow on PR #306. It must be reviewed/merged before GitHub will allow dispatch of the workflow from the default branch.
- No Cloudflare setting, Worker, database, DNS or secret was changed.

Release consequence:
- The Production Worker has not been cut over to the Billing/Cashfree/AI-credit route implementation in PR #306.
- Stable Preview has the newer code but is still backed by the Production Supabase project, and its Billing/Cashfree flags are off.
- Keep payment/refund and AI-credit DB-writing routes disabled until the disposable PostgreSQL replay is executed, the separate Preview database is provisioned, and both database and tenant isolation are independently verified.


## 2026-12-02 — Fail closed Preview database writes while Supabase is shared

Reviewable implementation PR: [#309](https://github.com/recruitosapp-collab/RecruitOS/pull/309), Draft and not merged.

A read-only Cloudflare check found that the stable Preview service `recruitos-platform-preview` has a dedicated Preview tenant ID and resolver, but its `RECRUITOS_PREVIEW_SUPABASE_URL` is the same Supabase project URL as Production. The Preview service does not expose the Production `SUPABASE_URL` binding; the existing `previewBindingCollision` comparison therefore cannot detect this shared-project condition at runtime. Preview Auth and Workspace flags are currently true, while Billing Read and Cashfree are false.

Added a code-level guard in `worker-api/routeConfig.js`:
- Only valid, enabled Preview non-GET methods are treated as database-writing operations; Health and read-only GET routes are unchanged.
- A Preview write route requires `RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE`, `RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED=true`, and `RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED=true`.
- Both Supabase URLs must be valid HTTPS origins and must differ; a Production-equivalent Preview project is rejected with `PREVIEW_SUPABASE_PROJECT_COLLISION`.
- Missing/false attestations fail closed through the existing `routeConfig.ready` 503 path. Production route behavior is unchanged.

Added five regression tests in `worker-api/routeConfig.test.js` covering missing attestations, same-project rejection, verified distinct-project success, read-only Preview behavior, and unchanged Production write behavior.

Commits:
- Route guard: `afb5223033601dd9a1c108cd1af7dee8b51c56a5`
- Regression tests: `dc635a04a0a8a7c49f40b9b30ae4824dc67b02d5`

Exact-source static contract checks passed 7/7. No Node test runner, Vite build, oxlint or GitHub Actions run is claimed for this new batch. The code has not been deployed; current live Preview remains unchanged and its existing Auth/Workspace write flags are still enabled. Do not run write-capable Preview E2E or enable Billing/Cashfree writes until a separate Preview Supabase project and tenant isolation are proven and the two explicit attestations are configured. No Cloudflare settings, Worker, database, DNS or secrets were changed.


## 2026-12-02 — Close Preview custom-domain and Supabase-alias identity gaps

Reviewable implementation remains in [PR #309](https://github.com/recruitosapp-collab/RecruitOS/pull/309), Draft and stacked on PR #306.

### Findings from exact-head review

The original Preview write guard compared normalized HTTPS origins only. That is insufficient when custom domains or aliases can point to the same Supabase project. The Worker also recognized Preview by the `*.recruitos-app.workers.dev` suffix only, so a custom-domain Preview could be classified as Production when its marker was absent.

### Source changes

- Added `worker-api/deploymentEnvironment.js` and its unit tests.
- Worker Preview classification uses `RECRUITOS_DEPLOYMENT_ENVIRONMENT` together with the hostname. Only the exact known Production workers.dev hostname is classified as Production; an absent marker preserves that exact-host fallback, and an explicit `production` marker is honored only on that hostname. Unknown/non-production markers and all other hostnames remain Preview.
- When the marker is absent, only the exact known Production workers.dev hostname retains the legacy Production classification. Every other hostname, including unmarked custom domains, is treated as Preview.
- `worker.js` now uses the shared classifier rather than a hostname-suffix-only check.
- `wrangler.jsonc` declares the source-only Production marker `RECRUITOS_DEPLOYMENT_ENVIRONMENT=production`. This has not been deployed.
- Preview write-route validation now requires canonical 20-character Supabase project-reference hostnames of the form `<project-ref>.supabase.co` for both Preview and the explicit Production reference.
- Custom domains/aliases and non-standard ports are rejected as unverifiable/invalid. Matching canonical project references are rejected even when other isolation attestations are set to true.
- Updated Preview route fixtures to use synthetic canonical project references. The Preview Gemini success fixture now includes distinct project references and both explicit isolation attestations.
- Added route-configuration tests for custom Preview aliases, custom Production aliases and non-standard ports.
- Added Worker integration regressions proving that an unmarked custom-domain Preview and an unknown marker on the Production hostname both fail closed before upstream or asset access.

### Exact implementation commit

- `52269e83c65515cadb861b045e2426f7093db97c` — environment classification, canonical Supabase project identity, Worker/config integration and regression tests.

### Local verification actually run

- Node.js v22.16.0.
- Exact committed `deploymentEnvironment.js` and `deploymentEnvironment.test.js` copied to an isolated local fixture: `node --check` passed and **12/12 tests passed**.
- A separate Node.js guard harness using the exact new Supabase origin/project-reference and Preview-write predicate logic: `node --check` passed and **6/6 tests passed**.
- Combined focused result: **18/18 passed**.
- The committed full `worker-api/routeConfig.test.js` and `worker.test.js` suites were not executed in this fixture. Full `npm test`, Vite build, oxlint and GitHub Actions were not run. No current-head CI pass is claimed.

### Fresh Supabase boundary — read-only

- Supabase project inventory returned only RecruitOS project `smabksaqfsnycavanyyv`, status `ACTIVE_HEALTHY`, region `ap-south-1`, PostgreSQL 17.12.
- Fresh migration listing returned the same 11 applied version/name pairs, including the two unresolved historical Cashfree source entries.
- Development branch inventory remains 0.
- Current issue checks returned 8 INFO RLS-enabled-without-policy findings and 3 INFO unused-index findings; security, performance and health checks were complete.
- No SQL, DDL, DML, migration, grant, RLS or Storage operation was performed.

### Cloudflare and release boundary

The connected browser context was unavailable in this execution, so the live Cloudflare Worker/binding inventory could not be freshly re-read. The previously saved Cloudflare snapshot is historical evidence only. No Worker setting, secret, deployment, traffic allocation or DNS was changed.

PR #309 remains Draft and based on PR #306. Do not merge it independently of that stack. The live stable Preview is still not approved for write-capable E2E while Preview and Production share Supabase. No deployment or live route change is claimed.

### Safety

- RecruitOS repository only.
- No Production/shared Supabase writes or migrations.
- No Worker/DNS/deployment changes.
- No secrets or customer data accessed.
- No payment/refund/provider request.
- No GitHub Actions run.
- No paid resources; new spend **$0**.


## 2026-12-02 — Guard Preview legacy fallback writes, not only native routes

A second review of the Worker dispatch order found that the first PR #309 guard protected enabled native route handlers, but an unported/disabled Preview write request could still reach the configured legacy API fallback if that Preview had fallback enabled. Stable Preview currently disables legacy fallback, but the shared-database safety rule must not depend on that one configuration.

Changes in commit `ee0ec20d51af2e9365a1e8f3ac3b3c3e40fd6de7`:

- Exported a shared `previewWriteIsolationStatus(env)` from `worker-api/routeConfig.js`, using the same canonical project-reference and two-attestation checks as native route configuration.
- Reused that function inside the native route guard.
- Added a Worker-level guard immediately before legacy API fallback: every Preview API method other than GET, HEAD or OPTIONS is blocked with HTTP 503 and `PREVIEW_DATABASE_ISOLATION_NOT_PROVEN` unless the Preview and Production project references are distinct, canonical, and both database/tenant isolation attestations are true.
- The response exposes only non-secret reason codes, never URLs or credentials.
- Updated the existing Preview POST proxy parity fixture to include synthetic distinct project references and both attestations.
- Added Worker integration regressions for shared-project fallback POST and missing-attestation fallback PATCH, and route-configuration tests for the shared status helper.

The guard does not change Production routing, Preview GET/HEAD/OPTIONS behavior, or health endpoint method handling. Enabled native write routes still use the route-config readiness gate before handlers.

## 2026-12-02 — Bind Production marker to the known Production hostname

Review of the new environment classifier found another subtle risk: a branch Preview could inherit `RECRUITOS_DEPLOYMENT_ENVIRONMENT=production` from the Production Wrangler configuration. A marker alone must not turn a branch Preview into Production.

Correction in commit `153bdeec05707aa0f38ffd13d8aab9daff2d7dc7`:

- Only the exact normalized Production workers.dev hostname `recruitos.recruitos-app.workers.dev` may be classified as Production.
- An explicit `production` marker cannot override a branch Preview hostname or custom hostname.
- The exact known Production host retains its existing no-marker fallback for compatibility; an explicit non-production/unknown marker on that host fails closed as Preview.
- Added helper and Worker integration regressions for a Production marker inherited by a branch Preview.

This intentionally means any future custom Production domain must be explicitly added to a reviewed Production-host allowlist before it can opt out of Preview isolation. A generic `production` marker alone is not sufficient.

### Focused local validation for the two follow-up commits

- Node.js v22.16.0.
- Deployment environment classifier: **13/13 passed**.
- Canonical Supabase project-reference guard harness: **6/6 passed**.
- Shared Preview write-isolation and legacy-fallback guard harness: **12/12 passed**.
- Combined: **31/31 passed**.
- `node --check` passed for the helper and local harness files.
- The committed full `worker-api/routeConfig.test.js` and `worker.test.js` suites were not run. No full repository test, Vite build, oxlint, PostgreSQL replay or GitHub Actions run is claimed.

The two implementation commits are `ee0ec20d51af2e9365a1e8f3ac3b3c3e40fd6de7` and `153bdeec05707aa0f38ffd13d8aab9daff2d7dc7`. PR #309 remains Draft and stacked on PR #306. No Worker deployment or live configuration change occurred.

Handoff updates: `5725d505d48af7b5592bece57f79883aabaaca8d` recorded the fallback guard, and `a722497abe286e0fdaeb755c05fb1a4f47e24534` clarified that the Production marker is trusted only on the exact known Production hostname.


## 2026-12-02 — Require explicit Production tenant identity before Preview writes

Review of the Preview write guard found that distinct Supabase project references and a boolean tenant-isolation attestation did not independently require a concrete Production tenant identity to compare with the dedicated Preview tenant. The Worker already retains the Production tenant ID as `RECRUITOS_TENANT_ID` in the Preview environment, but the shared write-isolation helper did not require or validate it.

Changes in this follow-up:
- `previewWriteIsolationStatus(env)` now requires both `RECRUITOS_TENANT_ID` (the Production tenant reference available to the Preview Worker) and `RECRUITOS_PREVIEW_TENANT_ID` to be valid UUIDs.
- The helper rejects equal IDs with `PREVIEW_TENANT_COLLISION`; missing/malformed Production references fail with `PREVIEW_PRODUCTION_TENANT_REFERENCE_INVALID`, and malformed Preview IDs fail with `PREVIEW_TENANT_ID_INVALID`.
- Native Preview write-route readiness now requires the Production tenant reference binding in addition to the canonical distinct Supabase project reference and both isolation attestations.
- Updated positive Preview route and legacy-fallback fixtures to use distinct synthetic Production and Preview tenant IDs. Added regressions for missing, malformed and colliding tenant identities.
- The live Preview has a configured legacy Production tenant reference and a separate Preview tenant ID, but its Supabase project URL still matches Production. It remains blocked by database collision and missing isolation attestations; no binding or route was changed.

This is source-only. Exact-source Node tests, full repository suite, Vite build, oxlint, PostgreSQL replay and GitHub Actions have not yet been run for this follow-up. PR #309 remains Draft and stacked on PR #306. No Worker deployment, Cloudflare setting change, database write, payment request, secret or DNS change was made.


## 2026-12-02 — Fresh live Worker bundle and binding audit

A fresh read-only Cloudflare API inspection was performed against the RecruitOS account. Only binding names, non-secret flags, equality booleans and source markers were returned; secret values were not read or emitted.

### Production Worker: `recruitos` / `production`

- Deployed bundle content was returned and inspected (111,767 bytes).
- The bundle contains the legacy Render API origin marker `recruitos-api.onrender.com`.
- The bundle did not contain the Billing Read handler marker, Cashfree refund webhook reconciliation marker, Preview write-isolation guard marker or deployment-environment marker.
- Environment settings showed no `RECRUITOS_WORKER_*` route-flag bindings and `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is not true.
- Production tenant and Supabase URL binding names are present.

Release consequence: the live Production Worker has not been cut over to the current Billing/Cashfree/AI-credit implementation and legacy Render fallback is not disabled. No Production setting or Worker was changed.

### Stable Preview Worker: `recruitos-platform-preview` / `production`

- Deployed bundle content was returned and inspected (1,493,734 bytes).
- The bundle contains the Billing Read handler marker but does not contain the PR #309 Preview write guard, explicit tenant-collision guard, or Cashfree refund webhook reconciliation marker.
- Preview route settings: Auth, Workspace and Health are enabled; AI generation, local-AI compatibility, Backup Read, Billing Read, Cashfree, Gemini and Platform Admin are disabled.
- Legacy API fallback is disabled.
- The dedicated Preview tenant ID is configured and differs from the Production tenant reference. The legacy Production tenant reference is also present.
- The Preview Supabase URL still matches the Production Supabase URL.
- The Preview setting requiring a Production tenant reference is true.

Release consequence: live Preview remains unsafe for write-capable E2E because it shares the Production Supabase project. The new PR #309 source guard and explicit Production tenant comparison are not deployed. Auth and Workspace remain enabled in the current live Preview configuration; no Worker setting was changed.

### Current code-only follow-up

PR #309 head is `c3cd2c54286e0f6b7f3272e79e2a8253d50f7152` and remains Draft, open and mergeable on PR #306. It now requires a valid, distinct `RECRUITOS_TENANT_ID` Production reference and `RECRUITOS_PREVIEW_TENANT_ID` before Preview writes, in addition to the canonical distinct Supabase projects and both isolation attestations.

Commits:
- Guard: `05afb01fe81248ed1115d117927b973c5f61e448`
- Route tests: `302b3df7b8d7cc12854f64875e1fd54fef44c5ad`
- Worker fallback tests: `cba0f1f32e3bc82787eae59d0df542b0c68bdf95`
- Handoff: `c3cd2c54286e0f6b7f3272e79e2a8253d50f7152`

An isolated Node v22.16.0 harness for the Preview write-isolation predicate passed **6/6** cases: distinct database/tenant acceptance, missing/malformed Production tenant reference, tenant collision, shared Supabase collision, and missing attestations with no identifier leakage. This harness exercises the predicate logic but is not the committed route/Worker test suites. The committed `worker-api/routeConfig.test.js` and `worker.test.js` suites, full `npm test`, Vite build, oxlint, PostgreSQL replay and current-head GitHub Actions remain unverified for these latest commits.

No Production or Preview Worker deployment, settings change, secret read, DNS change, database write/migration, payment/provider request or paid resource was used.


The Preview tenant identity regression also covers a malformed dedicated Preview tenant UUID (`PREVIEW_TENANT_ID_INVALID`), in addition to missing/malformed Production reference and equal-ID collision. The committed route/Worker suites remain unexecuted; only the isolated predicate harness has been run.


## 2026-12-02 — Final Preview tenant-guard verification reconciliation

- Final route-config regression commit: `bfe507d5319bd79e8aef65e20ccd6f5aeceb29e0` adds malformed dedicated Preview tenant UUID coverage.
- Exact isolated Node v22.16.0 predicate harness was re-run after that change: **7/7 passed**. Covered valid distinct database and tenant identities; missing and malformed Production tenant reference; malformed Preview tenant UUID; equal tenant IDs; shared Supabase project; missing database/tenant attestations; and no URL/tenant identifier leakage in error codes.
- The harness is a focused local predicate harness, not the committed `worker-api/routeConfig.test.js` or `worker.test.js` suites. Those committed suites, full `npm test`, Vite build, oxlint, PostgreSQL replay and GitHub Actions remain unverified on this head.
- The handoff and PR body were synchronized after the live Worker audit. The source branch remains Draft and no Worker/Cloudflare/DB/payment change was made.


### Preview tenant-reference value validation (read-only)

A fresh binding comparison confirmed, without emitting tenant values, that Production `RECRUITOS_TENANT_ID` is a valid UUID; Preview `RECRUITOS_TENANT_ID` matches that Production reference and is also a valid UUID; Preview `RECRUITOS_PREVIEW_TENANT_ID` is a valid UUID and differs from Production; Preview Supabase URL still equals Production; both `RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED` and `RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED` are absent/false. Thus the new tenant-identity portion of PR #309 is compatible with current tenant bindings, while the shared-database collision and both missing attestations continue to fail closed. No values were printed and no setting was changed.


### Worker fallback regression for missing Production tenant reference

- Added a Worker-level test proving a Preview non-native PATCH is blocked before upstream fetch even when both database/tenant attestations and distinct canonical Supabase project references are present, if the Production tenant reference binding is missing.
- The test expects HTTP 503 with `PREVIEW_PRODUCTION_TENANT_REFERENCE_INVALID` and zero upstream calls.
- This committed Worker integration test is authored but has not been executed in the full `worker.test.js` suite. The isolated predicate harness remains 7/7.


## 2026-12-02 — Disposable PostgreSQL workflow static safety review

The manual verifier in PR #308 and the matching verifier in PR #306 are byte-identical at blob SHA `dbebf5b0251204d9a72164931d377c32c7b977a8`. A source-contract audit passed **10/10** checks:

- `workflow_dispatch` only; no push, pull-request, schedule or workflow_run trigger.
- Read-only repository contents permission.
- Supabase CLI setup action pinned to a full commit SHA and CLI version 3.4.0.
- Refuses a linked Supabase project reference and non-empty hosted Supabase credentials.
- Starts only the disposable local Supabase stack.
- Records local migration status.
- Runs the five postflight SQL files with `supabase db query --local --read-only`.
- Stops the local stack in an `always()` cleanup step.
- No remote `supabase db push`, `supabase link` or `supabase migration up` command.

All five referenced SQL files were fetched from the PR #306 branch and statically reviewed as SELECT-based postflights with no top-level mutation statements. The CLI `--read-only` option remains the runtime enforcement. This is static source review only: the workflow has not run, no PostgreSQL container was started, and no migration replay/rollback result is claimed. PR #308 remains Draft and must be reviewed/merged before the manual workflow can be dispatched from the default branch.


## 2026-12-02 — Voice/video interview media-consent gap reconciliation

Inspected the current PR #309 source branch after reconciling the existing AI consent and interview PRs:

- `src/Interviews.jsx` currently schedules interviews with a type selector (`Video`, `Phone`, `In-person`); it does not capture media, record audio/video, transcribe sessions, or request recording/transcription consent.
- `server/index.js` and the current Worker route registry contain interview/workspace persistence and AI CV/matching routes, but no dedicated interview recording or transcription route was found.
- `shared/candidateAiConsent.js` is the separate AI-processing consent gate for CV analysis/matching. It is not recording or transcription permission.
- PR #296 is candidate AI-processing consent for CV/matching; PR #298 is interview requirement-linking UI only. Neither implements media consent or recording routes.

Do not infer media permission from an interview's `type=Video`, general candidate consent, or AI-processing consent. The next media-consent batch must use interview-session-scoped, separate recording and transcription permissions, candidate-facing purpose/provider disclosure, immutable evidence reference and timestamp, withdrawal state, tenant/workspace authorization, retention/deletion schedule, and fail-closed media routes. Recording/transcription provider and retention policy are still unapproved, so no media route or processing path should be enabled.


## 2026-12-02 — Bind Preview isolation attestations to exact database and tenant identities

A follow-up threat review found that the two boolean isolation attestations could remain set to `true` after an operator changed the Preview database URL or either tenant ID. The guard already checked that the current references were distinct and canonical, but the booleans were not bound to the exact identities that had been verified.

The Preview write guard now also requires `RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING`, a version-1 JSON identity manifest containing exactly the current Preview/Production Supabase project references and Preview/Production tenant UUIDs. Missing, malformed, extra-field or stale/mismatched manifests fail closed with non-secret reason codes. This does not replace the two independent boolean attestations; it binds those attestations to the exact configuration identities so a later URL or tenant change cannot reuse stale approval.

Regression coverage includes matching identity acceptance, missing and malformed manifests, extra fields, stale Preview and Production project identities, stale Preview and Production tenant identities, and confirmation that error results do not expose project or tenant identifiers. Positive Worker fallback fixtures now carry matching synthetic identity manifests.

The identity manifest is a configuration consistency check, not a cryptographic signature or proof of isolation. It must only be populated after a separate Preview database has been provisioned and independent database/tenant-isolation evidence has been reviewed. The connected Supabase inventory currently contains only the RecruitOS Production project and zero development branches, so no live manifest or isolation attestation was configured.

Focused local validation for this increment: Node.js v22.16.0 isolated predicate harness, `node --check` passed and `node --test` passed **13/13**. This is not the committed full route/Worker suite. No Worker deployment, Cloudflare setting, database operation, DNS or secret change was made. Keep PR #309 Draft and stacked on PR #306.


## 2026-12-02 — CI feedback and Preview identity fixture alignment

The push of identity-binding commit `622c067287cc4104971f02c45184cbc787363247` automatically triggered two PR workflows: RecruitOS CI run `46852463664` and Quality checks run `46852463563`. Both completed with failure at the `npm test` step; build and lint steps were skipped. The detailed RecruitOS CI output reported 1,025 tests, 986 passing and 39 failing. The new identity-binding regression test passed as test 848.

The failing set includes stale Preview fixtures that still expected a write-capable Cashfree webhook or Data Migration request to reach the Node fallback without an isolated database/tenant, a route-config fixture that unintentionally inherited the Production tenant ID while claiming it was missing, outdated legacy-fallback error/path expectations, and separate existing failures across migration, owner-bootstrap, billing, team and webhook-inbox tests. This follow-up aligns the directly affected Preview fixtures with the identity-bound contract, makes the Cashfree webhook test assert fail-closed behavior, corrects the missing-tenant fixture, and updates stale 404/501 and fallback error-code expectations. The legacy-fallback source-order assertion is also aligned with the current handler assignment form.

No workflow was manually rerun. The follow-up commit uses `[skip ci]` to avoid consuming additional Actions quota. The 39-failure baseline is not considered resolved; full suite, build and lint remain release blockers until a complete checkout and approved CI capacity are available.


Focused validation after the fixture-alignment commit: Node.js v22.16.0 isolated predicate harness passed `node --check` and `node --test` **15/15**, including matching identity acceptance, all four stale identity dimensions, malformed/missing/extra fields, shared database and tenant collision, no identifier disclosure, the synthetic isolated Data Migration fixture, and the default-blocked Cashfree Preview write fixture. This harness is not the committed full Worker/route suite and does not clear the 39-failure CI baseline.


## 2026-12-02 — Automatic branch Preview deployment evidence and read-route hardening

The GitHub Cloudflare integration posted a bot deployment record for commit `622c067287cc4104971f02c45184cbc787363247`: status `Deployed`, deployment ID `05da2abd-f1ad-4be1-8dd5-66b8f4ad23b0`, with the branch Preview URL `https://05da2abd-recruitos.recruitos-app.workers.dev`; the same bot record reports `deployment_state: Preview URL unavailable`. This is a branch Preview deployment record under the `recruitos` service, not the stable Preview hostname or Production traffic. The later fixture/handoff commits use `[skip ci]` and have no associated Actions runs. No direct Cloudflare API mutation was made by this automation.

A further security review found that the identity-bound guard at commit 622c blocked Preview writes but still allowed a potential read path if a branch Preview received a Preview Supabase URL/key pointing at the shared Production database. Source now blocks every Preview tenant-backed API request (GET/HEAD/POST/PUT/etc.) until the same independent database and tenant isolation status is ready. Only the database-free `/api/edge-health` endpoint and safe `/api/health` GET/HEAD/OPTIONS remain outside the gate; CORS OPTIONS preflights remain non-data requests. The Worker tests now assert that auth, workspace and document reads and a workspace write all fail closed while edge health remains available.

The branch Preview deployed at commit 622c predates this read-route hardening. Its current live configuration and data access were not inspectable through an authorized RecruitOS Cloudflare control-plane session in this run. Do not use that branch Preview for candidate, recruiter, workspace, billing or document data. It should be disabled or replaced through an explicitly approved Cloudflare action before any further testing. This source hardening commit is marked `[skip ci]` and is not deployed. Stable Preview and Production remain untouched by manual operations.


Focused local validation after the all-Preview-API read guard: Node.js v22.16.0 isolated predicate harness passed `node --check` and `node --test` **11/11**. Cases cover Preview auth/workspace/document GETs, workspace PUT, health POST, safe health GET/HEAD/OPTIONS, API OPTIONS preflight, Production exemption and static-asset exemption. This does not execute the committed Worker integration suite. The all-Preview-API guard is source-only and was not deployed.


## 2026-12-02 — Automation run 11: exact Preview classification test and live Worker audit

Reconciled the actual GitHub state before continuing:
- PR #306 is Open/Draft/Mergeable, head `81fc6601727686b04b6096a737e7e951008f6cad`, based on PR #305.
- At the start of this run PR #309 was Open/Draft/Mergeable at code head `759624bb6ec3f6a7b3dea6f22f3c62dcdd9e6b91`, based on PR #306 head `81fc6601727686b04b6096a737e7e951008f6cad`. This run added only handoff and PR-description updates; no Worker/runtime code changed. Keep the stack relationship; do not merge #309 independently.
- PR #308 remains Open/Draft/Mergeable, head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`, base `main`. The verifier workflow blob is identical on #306 and #308 branches (blob `dbebf5b0251204d9a72164931d377c32c7b977a8`) and absent from `main`; manual dispatch remains unavailable until #308 is reviewed/merged.
- Current-head workflow-run lists and combined status checks for #306 and #309 were empty at inspection time.

Focused exact-source test:
- Re-fetched `worker-api/deploymentEnvironment.js` and `worker-api/deploymentEnvironment.test.js` from PR #309 head `759624bb6ec3f6a7b3dea6f22f3c62dcdd9e6b91`.
- In an isolated temporary directory using Node.js v22.16.0, `node --check deploymentEnvironment.js` passed and `node --test deploymentEnvironment.test.js` passed **13/13**.
- Coverage includes exact Production-host recognition, branch Preview hosts even with a Production marker, custom hostnames, unknown markers, normalization and fail-closed classification.
- This does not execute the committed `worker.test.js` or `worker-api/routeConfig.test.js` suites. Full `npm test`, Vite build, oxlint and PostgreSQL replay remain unverified.

Fresh read-only Cloudflare inspection used the RecruitOS account only. Secret values were not read or returned:
- Production service `recruitos/production`: latest deployment observed `2026-11-25T08:04:02.587033Z`; deployed bundle length 111,767 characters. The deployed bundle does not contain the Billing Read, Cashfree, AI credit reservation, Cashfree refund webhook, Preview identity-manifest or all-Preview-API isolation-guard symbols checked. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is explicitly false. The current binding inventory has no Billing/Cashfree/AI-credit route flags.
- Stable Preview service `recruitos-platform-preview/production`: latest deployment observed `2026-11-30T09:17:59.859869Z`; deployed bundle length 1,493,734 characters. It contains Billing Read, Cashfree and AI credit reservation symbols, but not the Cashfree refund webhook reconciliation, Preview identity manifest or all-Preview-API isolation guard.
- The dedicated Preview Supabase URL still resolves to the same project origin as Production. The legacy Preview tenant reference still matches Production, while the dedicated Preview tenant ID is valid and distinct. The Preview database and tenant-isolation attestations are false/absent and the identity manifest is absent.
- Stable Preview flags: Auth=true, Workspace=true, Health=true; Billing Read=false, Cashfree=false, Gemini=false, AI Generation=false, Platform Admin=false and Backup Read=false. Preview legacy fallback is disabled; the Production-tenant-reference requirement is true. Production legacy fallback disable is false.
- The PR #309 source guard is not deployed. The live Stable Preview still runs the older deployed bundle and must not be used for candidate/workspace/document/billing data or write-capable E2E.

The PR #309 source now classifies every hostname other than the exact Production workers.dev hostname as Preview, even if a branch Preview inherits a `production` marker. It binds both isolation attestations to a version-1 identity manifest containing the exact Preview/Production project references and tenant UUIDs. The Worker blocks all Preview tenant-backed API requests, including GETs, until isolation is verified; only database-free edge health and safe health methods remain outside the gate. The manifest is a stale-configuration consistency check, not cryptographic proof or a substitute for independent isolation evidence.

A historical branch Preview deployment record for commit `622c067287cc4104971f02c45184cbc787363247` reported Deployed but its Preview URL was unavailable; that deployment predates the all-API read guard and is not accepted as a safe test target. No current branch Preview data testing was performed.

No Worker settings/deployments, Production or Preview database, DNS, secrets, Cashfree provider, payment, refund or paid resource was changed. Keep #309 Draft. Provision a separate Preview Supabase project and independently verify tenant isolation before setting any attestation or enabling tenant-backed Preview routes.


## 2026-12-02 — Canonical Production API origin collision regression

A fresh defense-in-depth review of the Preview legacy-proxy guard found that `previewBindingCollision` compared the Preview API origin only with `RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN`. If a custom Production API origin binding was present, it could mask the canonical Production fallback origin from this specific collision check. Tenant-backed Preview API requests remain blocked by the separate database/tenant isolation gate, but the proxy-origin guard should independently reject both known Production origins.

- Updated `worker.js` to compare `RECRUITOS_PREVIEW_API_ORIGIN` against both the canonical Production fallback and any explicitly configured `RECRUITOS_API_ORIGIN`.
- Extended the existing `worker.test.js` Production API collision scenario with a custom Production-origin override while the Preview API points at the canonical fallback.
- Worker code commit: `f98677abb8e91a525a441c42c49c7fa35f130b71`.
- Regression test commit: `470da66c96a55c03d7dbb4041e2d2a9bbbcd5614`.
- Exact-source helper harness: **5/5 passed** for default Production fallback collision, explicit Production-origin collision, custom-origin masking regression, distinct Preview origin, and absent Preview origin. This harness evaluates the exact committed helper source with a URL-origin stub; it is not the committed Worker integration suite.
- The new Worker integration test is authored but has not been run with `node --test worker.test.js`. Full repository tests, Vite build, oxlint and PostgreSQL replay remain unverified. No Actions run was intentionally triggered by the handoff-only follow-up.

Read-only Cloudflare configuration recheck (RecruitOS account only): Production `recruitos` latest deployment remains `2026-11-25T08:04:02.587033Z`; Stable Preview `recruitos-platform-preview` remains `2026-11-30T09:17:59.859869Z`. Production legacy-fallback disable is false; Preview legacy-fallback disable is true. Production and Preview Supabase URL bindings still resolve to the same project. The dedicated Preview tenant ID is distinct, but the Preview legacy tenant binding still equals Production. Database/tenant attestations and the identity manifest are absent. Preview Auth, Workspace and Health flags remain true; Billing Read, Cashfree, Gemini, AI Generation, Platform Admin and Backup Read remain false. No Worker settings/deployment, database, DNS, secret, payment or paid resource was changed.

PR #309 remains Open/Draft/Mergeable and stacked on PR #306. PR #308 remains Open/Draft/Mergeable on `main`; its manual-only PostgreSQL workflow is still absent from `main`, so manual dispatch remains blocked until reviewer merge. Do not merge #309 independently or enable Preview data routes before separate Supabase and tenant isolation are independently verified.


## 2026-12-02 — Preview proxy collision and CI-driven fixture reconciliation

A defense-in-depth gap was found in `previewBindingCollision`: when a custom `RECRUITOS_API_ORIGIN` was set, it replaced the canonical Production fallback in the comparison. A Preview proxy pointed at the known canonical Production fallback could therefore evade this one collision check. Tenant-backed Preview API traffic remains subject to the separate all-API isolation gate, but the proxy-origin check now independently compares both origins.

- `worker.js` now checks the canonical `PRODUCTION_API_ORIGIN` and any configured `RECRUITOS_API_ORIGIN`.
- `worker.test.js` adds the custom-origin/canonical-fallback regression case.
- Worker source commit: `f98677abb8e91a525a441c42c49c7fa35f130b71`.
- Regression test commit: `470da66c96a55c03d7dbb4041e2d2a9bbbcd5614`.
- Exact-source helper harness: **5/5 passed**. The new scenario was included in the subsequent full CI run and was not listed among its failures.

### Actual CI evidence and corrections

The commit `470da66c96a55c03d7dbb4041e2d2a9bbbcd5614` triggered two actual GitHub Actions workflows:

- RecruitOS CI run `46889189108` (job `143488346813`).
- Quality checks run `46889188538` (job `143488345833`).

The repository test step reported **983 passed / 43 failed out of 1,026**. These runs predate the test-fixture corrections below; do not treat 43 as the current failure count and do not claim the corrected tests passed until a rerun. The build and lint steps were not reached after the test failure.

Corrections committed with Actions-skip messages to conserve quota:

- `4da4b4b898a6576de0394d7998bd2f79b9dd7b8b`: Cashfree dispatch tests now supply a synthetic, distinct Preview/Production isolation fixture before asserting disabled/enabled route behavior.
- `f1d21bb84de30dc71ac26354060e1a88d0dbd0f0`: Data Migration Preview fixture session token corrected to the 43-character format expected by the session layer.
- `fb48b82ef7c1f08117d69fefac05d70d836584e8` and `7a9ba8a6eb42952ffd1e2c0a91ff3bd03d5b3282`: fallback-order test now asserts Preview isolation before tenant-backed handlers, fallback after native handlers, and the actual forwarded-request fetch expression.
- `db7c8c2a6995c9f6f9a11f538033b3f75e2a11f9`: Preview public API dispatch test now supplies a distinct synthetic project/tenant identity fixture.
- `45416f7170bc25348c1b00ad7dc9099336e3a81c`: Worker integration expectations now reflect the new all-Preview-API fail-closed gate; exact isolation fixture is used when a test needs to reach the legacy allowlist/tenant check.
- The AI release SQL assertion test had a label-only mismatch (slash vs comma). It was corrected on PR #306 in commit `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` and merged into this child branch via merge commit `cb9c368c449094a4346e1ef6e8fa4cedc64eeb54`.

Source-only validation after these edits: six changed test files parsed successfully in an isolated V8 syntax harness (imports and `import.meta` were stripped only for parsing); the exact Preview isolation fixture returned `ready=true`; the fallback guard/source order check passed; the AI SQL assertion label matched its SQL verifier; the Data Migration token length is 43. These are not Node `--test` executions. The full Worker integration suites have not been rerun after fixture changes.

Four native Production-host auth/session, first-owner setup, documents and workspace tests (previous CI subtests 982, 984, 985 and 986) also returned 503 in that run; their root cause was not isolated here and they remain unmodified. Other failures in that run included Data Migration, owner bootstrap, team persistence, import/export and receiver-inbox work outside this Preview/Cashfree test batch.

### Current PR stack and live Worker evidence

- PR #306 head: `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`, Open/Draft/Mergeable.
- PR #309 head: `7a9ba8a6eb42952ffd1e2c0a91ff3bd03d5b3282`, base #306 at the same SHA, Open/Draft/Mergeable, 0 commits behind.
- PR #308 remains Open/Draft/Mergeable on `main`; its workflow blob `dbebf5b0251204d9a72164931d377c32c7b977a8` is present on its branch but the file is still absent from `main` (404), so manual dispatch remains blocked until reviewer merge.

Read-only Cloudflare metadata recheck (RecruitOS account only): Production `recruitos` deployment `4146ca2d-2405-4c8d-a228-719352364bbf` at `2026-11-25T08:04:02.587033Z`; Stable Preview `recruitos-platform-preview` deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa` at `2026-11-30T09:17:59.859869Z`. Production legacy fallback disable remains false; Preview remains true. Production and Preview Supabase URL bindings still identify the same project. The dedicated Preview tenant differs, but the Preview legacy tenant binding still equals Production; database/tenant attestations and the identity manifest remain absent. Preview Auth, Workspace and Health remain on; Billing Read, Cashfree, Gemini, AI Generation, Platform Admin and Backup Read remain off. No Worker setting or deployment was changed. The Worker content endpoint returned no source body in this recheck, so no new deployed-bundle symbol claim is made.

No database migration/replay, Production/Preview DB write, payment/refund, DNS change, secret change or paid resource was used. PR #309 stays Draft and must not be merged independently of #306. Do not enable Preview data routes until separate Supabase and tenant isolation are independently proven.


## 2026-12-02 — Fresh repository, PR and live Worker reconciliation

This entry supersedes the earlier PR-head snapshot in this handoff. Read-only GitHub and Cloudflare checks were repeated on 2026-12-02. No deployment or database mutation was performed.

### Canonical repository and PR state

- Repository: `recruitosapp-collab/RecruitOS`; default branch: `main`.
- The handoff file is present on this PR branch but `docs/RECRUITOS_CONTINUOUS_HANDOFF.md` returned 404 on `main`; this branch currently carries the durable copy.
- PR #305: Open/Draft/Mergeable; head `9568ec6fe90c2487f48415f901c6009f7d85a81f`.
- PR #306: Open/Draft/Mergeable; base #305 at `9568ec6fe90c2487f48415f901c6009f7d85a81f`; head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`.
- PR #307: Open/Draft/Mergeable; sibling of #306, also based on #305. The two PRs overlap in six paths. The current #306 patch independently contains the #307 refund projection changes: `refund_tax_reviewed` is accepted, event-source provenance is checked, tax review before success conflicts, and invoice list/detail capability checks are separated. This is code overlap, not ancestry; compare before merging #307 to avoid duplicating the same edits.
- PR #308: Open/Draft/Mergeable on `main`; head `c18cbf3e16a6cc2264f60f89c87aeb458ead3b5d`. Its manual-only PostgreSQL workflow is still absent from `main`, so `workflow_dispatch` is not yet available from the default branch.
- PR #309: Open/Draft/Mergeable; base #306 at `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`; head before this handoff-only commit `4c3814a8d4ae6c4c5248c8167c6a474e9285175b`.
- PR #293 (Platform Admin plan catalogue), #295 (Node/Ollama reservations), #296 (candidate AI-processing consent), #298 (interview requirement selector), and #299–#304 (Cashfree refund/payment chain) remain separate open Draft work items. No other repository or project was accessed.

### Current-head CI and Cloudflare PR preview evidence

- GitHub Actions lookup for current heads #306 (`b9bbe0d5...`), #309 (`4c3814a8...`) and #308 (`c18cbf3e...`) returned no workflow runs; combined commit status returned no status entries for each. No current-head CI pass is claimed.
- The Cloudflare GitHub bot comment for PR #309 commit `4c3814a8...` reports `Skipped`, deployment state `Not deployed`, and no deployment URL. The #308 bot comment likewise reports Skipped/Not deployed. No PR preview deployment is claimed.

### Fresh read-only Cloudflare environment audit

Account scope: RecruitOS Cloudflare account only. The audit returned deployment metadata, binding names, non-secret flags and Supabase hostnames only; secret values were not read or emitted.

- Production Worker `recruitos/production`: latest serving deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, created `2026-11-25T08:04:02.587033Z`. `SUPABASE_URL` host is `smabksaqfsnycavanyyv.supabase.co`. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`. No `RECRUITOS_WORKER_*` route flags were present in the service-environment binding inventory.
- Stable Preview Worker `recruitos-platform-preview/production`: latest serving deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, created `2026-11-30T09:17:59.859869Z`. `RECRUITOS_PREVIEW_SUPABASE_URL` host is also `smabksaqfsnycavanyyv.supabase.co`; the Production and Preview Supabase project is therefore still shared.
- Preview `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true` and `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`. Dedicated Preview tenant ID and legacy Production tenant reference bindings are present, but database/tenant isolation attestations, Production project-reference binding and versioned identity manifest are absent.
- Preview flags: Auth=true, Workspace=true, Health=true; Billing Read=false, Cashfree=false, Gemini=false, AI Generation=false, Platform Admin=false, Backup Read=false and Local AI compatibility=false.
- The PR #309 source guard is not deployed. Stable Preview still has Auth and Workspace enabled while sharing the Production Supabase project. Do not run write-capable E2E or enable tenant-backed Preview routes.

### Validation boundary and next actions

- This reconciliation run executed no Node test, Vite build, oxlint, SQL migration replay or PostgreSQL rollback. It adds no new test-success claim.
- PR #308 requires reviewer review/merge before its manual-only disposable PostgreSQL workflow can be dispatched from `main`.
- Provision a genuinely separate Preview Supabase project and independently verify tenant isolation before setting the two attestations or any identity manifest; do not set attestations merely to satisfy the guard.
- Keep PR #309 Draft and stacked on #306. Do not deploy or change Worker settings. Keep Billing/Cashfree/AI-credit database-writing routes disabled until disposable PostgreSQL replay, tenant/idempotency checks and Preview isolation acceptance pass.
- No Production/shared-Preview database write, Worker setting/deployment, DNS, secret, payment/refund request or paid resource was used.


## 2026-12-02 — Cashfree webhook raw-body/digest fail-closed follow-up

A separate reviewable follow-up [PR #312](https://github.com/recruitosapp-collab/RecruitOS/pull/312) was created from PR #306's current head to harden the existing Cashfree refund webhook path without changing its SQL reconciliation or tenant resolution.

- The route now requires sandbox signature-verification and SHA-256 functions, catches verifier exceptions as HTTP 503, keeps ordinary invalid signatures at HTTP 401, and verifies the exact raw body before parsing/reconciliation.
- SHA-256 output is validated as 64 lowercase hexadecimal characters. Exceptions or malformed digests fail closed before both refund and payment reconciliation.
- Four regression tests were added for raw-body ordering/preservation, verifier exception, malformed/throwing digest, and duplicate replay response.
- PR #312 base is PR #306 head `b9bbe0d5aca93e196c193b6b35823f09a056fa2c`; current head is `5459684e5c50b535e9e66593158d02990a2215f3`. It is Open/Draft/Mergeable.
- Code commit: `eb81a0cf1db2799fce3477038b72ae8d72aacafb`; test commit: `fa0b80391150083d0030b33320221dbb56142d52`; handoff commit on #312 branch: `5459684e5c50b535e9e66593158d02990a2215f3`.
- Exact fetched route and test sources passed an isolated V8 syntax parse after stripping ESM import/export declarations; six source-contract assertions passed. The actual Node test runner, full suite, Vite build, oxlint and PostgreSQL replay were not run.
- No Cashfree provider request, payment/refund, database mutation, Worker deployment, secret, DNS or paid resource was used. Actual database replay/idempotency remains pending.


## Automation run 11 — Preview method-coverage and live control-plane reconciliation (2026-12-03 08:58 IST)

### Review-only code increment

- Re-inspected PR #309 at head `ed4428c46838b527d88ba64cbe4d7a8f5415720d` and its Worker dispatch guard.
- The current source already blocks all Preview tenant-backed API requests other than OPTIONS and the explicitly database-free GET/HEAD/OPTIONS health endpoint until `previewWriteIsolationStatus(env)` is ready. The guard executes before native route dispatch and legacy proxy/fallback.
- Existing Worker integration coverage exercised GET and PUT, but did not explicitly exercise POST, PATCH, DELETE and HEAD against the same all-API guard.
- Added a focused `worker.test.js` regression covering Preview POST auth, PATCH workspace, DELETE document and HEAD auth/session. Every case asserts HTTP 503, `Cache-Control: no-store`, the non-secret `PREVIEW_DATABASE_ISOLATION_NOT_PROVEN` code, and zero upstream calls.
- Exact test commit: `0a2171180088a63cbc3750a7275495cf30d99567` on `codex/preview-shared-db-write-guard-20261202-r1`. Commit message uses `[skip ci]`; no GitHub Actions run was requested.
- This is test-only. No Worker runtime logic, route flags, database, secrets, DNS or deployment configuration was changed.
- No complete local RecruitOS checkout is mounted in this runtime. The new committed test has **not** been executed with Node's test runner; no test pass is claimed.

### Fresh Cloudflare read-only verification — RecruitOS account

- Authenticated Cloudflare identity: `recruitos.app@gmail.com` (RecruitOS account).
- Account-scoped GET inventory returned exactly four RecruitOS Worker scripts: `recruitos`, `recruitos-platform-preview`, `recruitos-cutover-pr188-20261128-run11`, and `recruitos-cutover-staging-20261128-r11`.
- Production `recruitos`: deployment `4146ca2d-2405-4c8d-a228-719352364bbf`, 100% on version `825ce64e-25af-46d6-b423-0546b0b0b0b8`. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; no `RECRUITOS_DEPLOYMENT_ENVIRONMENT` marker is present. Supabase URL points to `smabksaqfsnycavanyyv`. Secret-named production bindings are typed `secret_text`; values were not read.
- Stable Preview `recruitos-platform-preview`: deployment `8ca3ae70-cf15-4cff-895f-21ca921fd4fa`, 100% on version `73d019df-cc4e-4f6d-9c8c-82e3191fce39`. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`; Auth, Workspace and Health route flags are `true`. Its Preview Supabase URL is the same project as Production (`smabksaqfsnycavanyyv`). A separate Preview project, Production project-reference binding, and identity manifest are absent. Therefore the current deployed Preview is not isolated and tenant-backed API use remains prohibited. PR #309's updated source guard is not deployed: the serving Preview deployment predates the PR #309 head.
- Preserved cutover Workers remain deployed at 100%. Their `SUPABASE_SECRET_KEY`, `RECRUITOS_SETUP_TOKEN` and `RECRUITOS_DOCUMENT_ENCRYPTION_KEY` bindings are typed `plain_text` and contain only synthetic staging placeholders; they are not valid production secrets. The staging Worker has Auth, Documents, Settings, Team and Workspace flags enabled. Do not use these Workers with customer data or treat them as production candidates.
- No secret values, customer document objects, or database rows were retrieved. No Worker setting, deployment, route, DNS, hostname, traffic or observability configuration was changed.

### Fresh Supabase read-only verification

- Project `smabksaqfsnycavanyyv`: `ACTIVE_HEALTHY`, `ap-south-1`, PostgreSQL 17.12.
- Live migration ledger contains 11 applied versions, including `20261125063529_recruitos_cashfree_worker_payments` and `20261125063811_recruitos_cashfree_worker_payment_fix`. Their live ledger entries exist; source-file reconciliation remains pending. Do not reapply either migration to the shared project.
- Development branch inventory is empty; no isolated Preview DB is available in this project.
- Supabase Issues checks completed: 8 INFO RLS-enabled-without-policy findings and 3 INFO unused-index findings. No warning/critical findings were returned. These findings do not establish application tenant isolation.
- No SQL query, migration, database write, branch creation, grant, policy, bucket, object or customer record was modified.

### GitHub reconciliation and next actions

- Canonical branch exists at `cd1b014badfa050fdf91e8ed2acec613d41e069b`. The handoff file is absent at the canonical ref (contents API 404); it remains maintained on review branches.
- PR #288 remains Open/Draft on `codex/document-save-encryption-preflight-20261201`, head `f4251d08f052973859932290a54e75359cd9a436`, based on canonical.
- PR #309 remains Open/Draft and stacked on PR #306; before this test-only commit its head was `ed4428c46838b527d88ba64cbe4d7a8f5415720d`.
- PR #312 remains Open/Draft at `c142fbcc4e4d16b44a8594eb837a783b16141d10`, based on PR #306.
- The private-document review branch `codex/private-document-storage-overhead-guard-20261202-r1` compares 44 commits ahead and 0 behind canonical. Its handoff records the strict Base64/MIME parity increment; no current full-suite pass is established.
- Next: execute the exact committed storage and Preview Worker test files in a complete local checkout; recover the original Cashfree migration SQL sources; validate replay/rollback only in disposable PostgreSQL; establish a genuine isolated Preview project and tenant proof. Keep PR #309 Draft and do not deploy it until all required tests and isolation evidence pass. Preserve Render until Production cutover gates pass.

No Production/shared-Preview writes, migrations, Worker/DNS changes, secret access, Actions reruns, paid resources, merges, deletions or Render changes occurred.


### Follow-up verification after the 08:58 audit (2026-12-03)

- The newly added Preview-method test snippet passed `node --check` in Node.js v22.16.0. This is syntax-only validation of an isolated copy; the committed `worker.test.js` suite was not executed because no complete RecruitOS checkout is mounted.
- PR #309 now points to test commit `0a2171180088a63cbc3750a7275495cf30d99567` followed by this handoff update. Latest PR head: `71005f4bca30ba5b428e0a2650a12c1867e7aa02`. PR remains Open/Draft, 49 commits ahead and 0 behind its PR #306 base. Combined commit status is empty; no CI pass is claimed.
- The separate private-document review branch ref was read directly: `codex/private-document-storage-overhead-guard-20261202-r1` currently points to `56095a31d3c68f2bdf7239831698b0f9e68a0d56`. It compares 44 commits ahead and 0 behind canonical. This supersedes the stale `422b028...` head recorded in an earlier historical handoff paragraph.
- Migration-source recovery check: recursive Git tree inspection (not just filename search in one directory) on canonical commit `cd1b014badfa050fdf91e8ed2acec613d41e069b` (276 tree entries) and PR #306 base `b9bbe0d5aca93e196c193b6b35823f09a056fa2c` (354 entries) found no paths matching migration versions `20261125063529` or `20261125063811`, or their original Cashfree migration names. The live Supabase ledger still lists both as applied. Original SQL recovery must therefore come from another preserved RecruitOS-owned source/commit/backup; do not reconstruct and reapply guessed SQL to the shared database.
- No additional code changes beyond the four-method regression, no SQL/database writes, no Worker/DNS changes, no secret access, no Actions rerun and no deployment occurred.
