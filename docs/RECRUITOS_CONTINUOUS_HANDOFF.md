# RecruitOS Continuous Handoff — AI Billing & Release

Last reviewed: 2026-11-30
Repository: `recruitosapp-collab/RecruitOS`
Workstream: AI Billing & Release

## Canonical repository state

- The active integration base for this work is `codex/billing-preview-draft-catalogue-clean-20261130`, at base commit `b5c3b05480b4a59d97b95ea6f80fad86530f4557`.
- This is a long-lived integration branch, not the default branch. Keep billing follow-up PRs based on this branch until the integration chain is reconciled with `main`; do not recreate its existing Worker, migration, or UI layers.
- Separate candidate branches exist for invoice/payment source registry and refund-ledger work: `codex/billing-invoice-payment-source-registry`, `codex/billing-refund-postgres-ledger`, and `codex/cashfree-refund-reconciliation-ledger`. They are not part of the current billing integration base. Inspect and reconcile their migrations/RPCs before porting anything; do not create duplicate invoice or refund tables.
- The repository did not contain `docs/RECRUITOS_CONTINUOUS_HANDOFF.md` on the default branch or current integration base before this work. This file is the durable handoff record.
- The only open issue surfaced by the current repository issue search is [#281 — CV-assisted candidate profile creation and CSV/Excel bulk import](https://github.com/recruitosapp-collab/RecruitOS/issues/281). Treat its Preview tenant-isolation acceptance criterion as blocked until a genuinely isolated Preview Supabase project is proven.

## Changes in the current review branch

Branch: `codex/billing-owner-read-draft-catalogue-guard-20261130`

Base: `codex/billing-preview-draft-catalogue-clean-20261130`

- Billing owner-only reads and mutations now require the existing database-backed `aiCredits.assertOwner({ actorId })` check after the session-derived user snapshot check. The result must explicitly be `{ allowed: true }`; missing, false, revoked, or unavailable assertions fail closed before subscription settings or the AI ledger are read.
- The assertion RPC requires an active `workspace_memberships.role_key = 'owner'` row and a matching active owner snapshot, with a row lock. A cached `users.isOwner` value alone is not treated as sufficient authorization.
- The subscription response now exposes `catalogue.version`, `catalogue.draft`, and `catalogue.publicPlans`. Checkout is reported available only when the catalogue is explicitly published and the sandbox provider is ready.
- The Billing UI treats missing publication metadata as draft, removes its duplicated hard-coded draft plan fallback, labels draft totals as not payable, hides payment-phone collection while the catalogue is draft, and disables checkout.
- When a published plan is eventually supplied, the UI uses the Cashfree Worker checkout contract (`planVersionId`, billing interval, normalized phone, and a UUID idempotency key) and requires `mode = sandbox` plus a non-empty payment session.
- The old `POST /api/billing/subscription` `start_checkout` / `verify_checkout` calls were incompatible with the Worker routes. Checkout now targets `POST /api/billing/cashfree/checkout`. Payment return/refresh is read-only and never claims payment success; it waits for the signed server-side webhook to update subscription state.
- Regression coverage was added for stale/demoted owner membership, missing or negative owner assertions, draft catalogue checkout blocking, Cashfree request shape, and read-only payment-return behavior.

## Current Worker and release posture

- The Worker has separate `billing-read`, `cashfree-billing`, and `ai-generation` dispatch groups.
- `wrangler.jsonc` and `wrangler.preview.jsonc` keep billing, Gemini, Cashfree, and other customer-facing Worker route flags disabled by default. Do not enable them as part of this handoff.
- Preview config has dedicated binding names and a production-tenant-reference guard, but this is not proof of independent Supabase storage. Stable Preview must be treated as sharing Production Supabase until a separate Preview Supabase project and tenant isolation are proven.
- No write-capable Preview E2E, database migration, deployment, production mutation, DNS change, secret change, paid resource, or payment was performed.

## Verified implementation boundaries

- Worker Gemini is currently limited to tenant-owned job-description generation. The Worker explicitly rejects candidate CV parsing, candidate matching, and recruitment-email tasks; those remain local-only. Do not enable candidate-bearing Gemini prompts without record-bound candidate consent, tenant-owned source resolution, PII minimization, and audit evidence.
- The current Worker route registry does not contain AI voice/video interview endpoints. The existing Interviews UI is scheduling/record management, not an AI interview provider integration.
- Node/Ollama durable reserve-before-generation parity is not yet fully ported to the current Worker integration chain.
- Platform Admin has workspace-level plan overrides and AI credit adjustments. A global plan catalogue draft/edit/publish UI and API are not yet verified.
- The current public plan list is a draft proposal, not an approved commercial catalogue. No plan prices, limits, or credit quantities should be treated as approved or used to create Cashfree orders until immutable published `plan_versions` are exposed to the Billing UI.
- The Worker billing-read route now uses the tenant-locked `recruitos_billing_read` projection and the new owner-authorized `recruitos_billing_plan_catalogue_read` projection. The published catalogue is empty by default: plan-version visibility/signup flags default false, publication actor/reason are required, and no commercial values are seeded. Checkout remains disabled until an approved immutable version is published.
- Cashfree checkout and signed webhook persistence are present behind disabled flags. The Billing UI now uses the checkout endpoint contract, but checkout intentionally remains unavailable while the catalogue is draft. Exact order-status readback and provider refund lifecycle still need a tenant-scoped design.
- Invoice/payment registry and refund-ledger work exists on separate branches; reconcile it against the current integration base before adding further invoice or refund migrations.

## Next priorities

1. Add the Platform Admin global plan catalogue workflow: draft, validate, publish immutable versions, and audit actor/reason. Publishing must remain blocked until an explicit business-owner approval record is verified; do not seed or publish the current proposed prices, limits, or credit quantities.
2. Add a tenant-scoped Cashfree order-status read projection so the return page can show the exact order's pending/paid/failed state without mutating payment state. Continue to treat only signed webhooks as payment authority.
3. Reconcile invoice/payment registry and refund-ledger candidate branches; then implement sandbox-only refund initiation, webhook reconciliation, replay protection, and idempotent ledger reversal.
4. Port Node/Ollama durable reservation/settlement without weakening current tenant and idempotency guarantees.
5. Implement candidate CV analysis/matching only after server-side record binding, candidate consent, redaction, retention controls, and reviewer approval are complete. Track issue #281 without using shared-Preview write tests.
6. Design AI voice/video interview routes only with explicit participant consent, retention/deletion controls, and tenant-scoped recording access.
7. Run focused local Node tests, full test/build/lint when available, and chronological disposable-PostgreSQL replay/rollback. Do not use shared stable Preview for write-capable E2E.
8. Only after release evidence is complete, plan a separate Worker cutover/rollback review. Do not remove Render in this workstream without a verified rollback path.

## Latest review evidence

- Draft PR: [#286](https://github.com/recruitosapp-collab/RecruitOS/pull/286), targeting `codex/billing-preview-draft-catalogue-clean-20261130`.
- The branch is based directly on the selected integration branch. GitHub's PR creation response reported `mergeable: false`; re-check the current compare and PR status before merging.
- Focused source-contract review: 10/10 checks passed. This is not a Node test run.
- PR-triggered GitHub Actions runs #807 (RecruitOS CI) and #1406 (Quality checks) completed with failure. Their jobs returned `steps: null` and `logs_url: null`; no test/build/lint command execution is evidenced. No rerun was started to conserve Actions quota.
- No local Node test runner, Vite build, oxlint, PostgreSQL replay, or deployment was executed in this run.

## Test and evidence policy

- Source-contract checks are not full Node tests. Report them separately.
- Do not claim GitHub Actions, build, lint, PostgreSQL replay, or deployment succeeded unless an actual run/result is available.
- Conserve Actions quota; prefer focused local tests and inspect runner/job evidence before any rerun.
- Never copy Preview data into Production or mutate Production.
- Never export passwords, session tokens, API secrets, or another tenant's data.
- No real payments. Cashfree remains sandbox-only and fail-closed when configuration or published plan versions are absent.


## Durable billing read and published-plan projection (2026-11-30)

Current review branch: `codex/billing-durable-read-projection-20261130-r1`

Base: PR #286 head `6501d7006e942b753e978912dbb8a17d08dab5eb`.

Successor PR: [#287 — Wire tenant-locked billing reads and published plan catalogue](https://github.com/recruitosapp-collab/RecruitOS/pull/287).

### Implemented

- Worker subscription reads now call the existing owner-locked `recruitos_billing_read` RPC after durable subscription-expiry reconciliation. The AI ledger read route uses the same bounded projection instead of reading the full ledger directly.
- Added `recruitos_billing_plan_catalogue_read(uuid,text)`, which revalidates the current workspace Owner and returns only active, effective, published, public immutable plan versions. The response includes each exact `planVersionId`, version, paise amounts, entitlements, limits/features, trial days and signup availability.
- Added `plan_versions.is_public` and `signup_enabled`, both defaulting to false, plus publication timestamp/actor/reason and retirement metadata. Published/retired commercial terms are immutable; draft-to-published requires publication metadata.
- Cashfree order-intent and trial-start RPCs now independently require a public, published, effective, signup-enabled version with publication actor/reason metadata. The Free-plan transition requires a public published zero-price Free version. This prevents bypassing the catalogue read by submitting a hidden version ID directly.
- Trial and Free-plan mutation routes use tenant-pinned idempotent RPCs and require a stable idempotency key plus immutable plan-version ID. Trial/Free duplicate RPC responses replay their original event result rather than a later mutable subscription snapshot.
- Billing UI uses proposed plans only while the published catalogue is empty. Published plans are rendered from immutable database versions; checkout requires the selected version to be signup-enabled, have a positive configured interval price, and have the Cashfree sandbox provider ready.
- Legacy workspace settings are now read only for invoice display compatibility. Subscription and AI-ledger data no longer use the legacy settings projection. Invoice/payment registry reconciliation remains outstanding.
- No plan rows, prices, credit quantities or commercial approvals were seeded or published.

### Exact commits

- `fd6204bf71ee1d5719b38bb4d0fc079ed7a04a58` — tenant-bound billing and plan-catalogue repository methods.
- `da5bb111ababade95144d7ffe0d5b48dc49d4664` — immutable published-plan catalogue migration.
- `cbe83aeb75a84737e74b5fef717ffa3e9663e3b0` — durable Worker billing reads and subscription mutations.
- `2e51e510b8430173809e11a3a5d12dff7aae24a1` — separate draft proposals from published checkout versions.
- `67cdabc78954913f9cdb90d738d4a9ccb3e21429` — Worker billing route regression coverage.
- `717d058965db8f4024a07386707005140280d4b4` — repository and migration tests.
- `b56974c95a5aa11827681cb78845b0012404d650` — enforce publication/signup policy inside trial and Cashfree RPCs.
- `5676d5a9b2bef9ba39dc3cdc77b5ff228821373b` — stable idempotent subscription replay results.
- `3b19757a2a725c2915f1a41fbe27be911e76fe8a` and `c7800f33c6dab691ed100edd6dd9071855c07164` — additional regression assertions.
- `99a62de4877c8a53acad3ace74aff56ff5dc037c` — remove obsolete route crypto dependency.
- `53d3634d62ec7fa1a5feb715ea994ff921fe8793` — distinguish published prices and unavailable billing intervals in the UI.

### Focused verification

- JavaScript syntax parsing passed for `aiCreditRepository.js`, `billingReadRoutes.js`, `billingReadRoutes.test.js`, and `billingReadProjection.test.js`.
- An isolated V8 harness executed the repository methods for `recruitos_billing_read`, `recruitos_billing_plan_catalogue_read`, `recruitos_subscription_reconcile_expiry`, and `recruitos_subscription_start_trial`; tenant/actor payloads and paise-to-INR mapping were verified.
- An isolated V8 Worker-route harness exercised the owner-authenticated subscription read; it returned the durable plan/subscription, draft proposal metadata, legacy invoices only, and `checkoutAvailable=false` with no published versions.
- Focused source-contract checks: 14/14 passed.
- Node's actual test runner, Vite build, oxlint, GitHub Actions execution, PostgreSQL migration replay/rollback, and authenticated Preview E2E were not run. The repository's earlier Actions runs #807/#810 and #1406/#1409 had no executable steps/logs; no rerun was started to conserve quota.

### Remaining blockers and safety

- PR #287 is a Draft successor to #286; do not merge before the migration chain is replayed in disposable PostgreSQL and the repository's real Node tests/build/lint run.
- No business-owner approval record exists. The catalogue read is empty by default and checkout remains unavailable until a separately reviewed Platform Admin publication workflow verifies explicit approval.
- Stable Preview shares Supabase with Production. No write-capable Preview E2E or DB-writing deployment is permitted until genuine Preview DB isolation and tenant isolation are proven.
- No migration was applied, no Production/Preview data was modified, no deployment or secret change occurred, and no Cashfree/Gemini provider request or payment was made. All billing, Cashfree and Gemini Worker flags remain default-off.


### Follow-up hardening and current branch head

- Versioned plan display names are stored in `plan_versions.display_name`; the public catalogue and current-subscription projection read that immutable name rather than relying on a mutable plan-table name. Legacy rows fall back only for display and are not exposed as published catalogue entries without publication metadata.
- The plan-version guard also blocks draft-to-retired transitions and assigns retirement timestamps server-side.
- Cashfree checkout availability now requires `provider.mode === 'sandbox'` in the Worker response and again in both Billing UI load paths. A configured non-sandbox provider cannot make the checkout button available.
- The AI ledger response preserves the existing `summary.balanceByBucket` UI contract while sourcing balances from the durable billing projection.
- Focused route tests now cover non-sandbox checkout blocking and the existing AI ledger summary contract.

Additional exact follow-up commits:

- `d4a5c7ae27321ce8008f8845b3dd3e4bf4c782ec` — server-side checkout availability requires explicit sandbox mode.
- `8549b47a779e591bc4dbb984c46dafe269a5c44d` and `fb784e2fb299c21246afe3550beb1faacb618d5b` — Billing UI requires sandbox mode on refresh and initial load.
- `0b2c6ffd894d1f8b6b33130015488298d3a5384f` — regression test for non-sandbox provider mode.
- `d844e5197013eca5101ad7c2ecdd1bc653092bc8`, `00b3a875618a5601af9e74a604ee073fab1e94ce`, `4bfcefeaf320e4cbcadcca1fd5efcd9640e2bc77`, `94162aec1d484a67e789a88aea563144a5cb443e`, `e17791c8b93d184a060651f048b92f68d21481ea`, and `03bf127288f51b6520e972c87b7ddd4ff03ee67c` — versioned plan display name, immutable retirement, and current billing projection hardening.
- `518c965e022ef8b33a9e4b0ed9a7fb564d9b2062`, `8338362b162167221cc65952ed37c47c296cba71`, and `b18cefb2eb925262bd17bf653554b64f6f87350f` — regression assertions for versioned display names and legacy fallback.
- `cb3e6198f9ff055e3ac8191bad6b561dfeb313ea` and `e2ef1cb72216393be5e9a647b9de46c8326550aa` — preserve the AI ledger balance summary contract and test it.

Latest source branch head before this handoff update: `b23933523b67c4c2c3950670b48683fab6dec007`.


## Platform Admin global plan catalogue workflow (2026-12-01)

Current branch: `codex/platform-admin-plan-catalogue-20261201-r1`  
Base: PR #287 head `554556629f55b4f55adecafa54292c131767a6c0`.  
Review PR: [#289 — Platform Admin global plan catalogue](https://github.com/recruitosapp-collab/RecruitOS/pull/289) (Draft, mergeable, not merged). Latest source commit: `4bcf63b85cf29d0d757d7971518054ad02b2e662`.

### Implemented

- Added global Platform Admin plan catalogue UI for draft creation/editing, validation and immutable publication.
- Added Worker-only routes under `/api/platform-admin/plan-catalogue`. New catalogue paths are reserved while the Platform Admin Worker flag is disabled, so they cannot fall through to Node/Render.
- Added SQL RPCs for catalogue listing, idempotent draft save, draft validation and publication.
- Draft updates use optimistic `draft_revision` checks; stale writes return conflict.
- Published and retired plan versions remain immutable under the existing plan-version guard.
- Added server-only business-owner approver and commercial approval tables. No approvers or approval records are seeded, and no HTTP endpoint can create them.
- Publish requires a current active business-owner approver distinct from the publishing platform admin, a fresh unused approval record, and exact JSON equality with the plan version's current terms. The approval is consumed once in the same transaction.
- Draft and publish commands use UUID idempotency keys and append platform-admin audit events.
- Added `docs/RecruitOS-Platform-Admin-Plan-Catalogue.md` with the out-of-band approval process and safety gates.

### Review commits

- `8f3252bdd38884ecd4218eb93f542e709928182e` — server-only approval/idempotency tables and RPC migration.
- `04b54ceb5cd892aa41cf9e3747f273a396a114eb` — exact Worker route/method registration and disabled-path reservation.
- `41e19b8fee688370b30856e7c98b3235f4766975` — repository RPC wrappers and input validation.
- `9580395a8f99695028e77f7586ed5ba211a39dd4` — session/Origin/platform-admin route handlers.
- `89d61dbae718e05f0050680a4d7d330018c014e6` — global catalogue editor UI.
- `e5865f688240728b981a6b0943b1613a295984a3` — clear validation when draft inputs change.
- `4bcf63b85cf29d0d757d7971518054ad02b2e662` — bound the internal plan registry name to its 100-character column limit.
- `390fdfe1ea0485f2452439450912dc8fb3acb7f2` — route authorization and approval-gate tests.
- `2bb6923419244b20b9208a50518f9ed2100be9b8` — repository RPC contract tests.
- `387dda7db753aba03a1e7810ac092adcb0f0e68b` — migration invariant tests.
- `85bfd8762048cfbaf8a92e7e7811e8384b11aa37` — UI gate tests.
- `7a8e2455bf7cae3783a7c56802098c6aeb82749e` — plan catalogue operational documentation.

### Verification and blockers

- Executed isolated V8 source-contract checks: route configuration 5/5 paths, Worker handler 8/8 scenarios, repository 7/7 checks, migration invariants 7/7 and UI source checks 5/5. JavaScript syntax parsing passed for routeConfig, platformAdminRoutes and platformAdminRepository (3/3). These are in-memory V8 checks, not the repository Node test runner.
- Added 9 route tests, 6 repository tests, 4 migration invariant tests and 2 UI source tests. They are committed but have not been executed by Node's test runner in this run.
- Full Node regression, Vite build, oxlint and PostgreSQL replay/rollback remain pending.
- PR #287's Cloudflare bot previously reported a branch-scoped build/deployment success for commit `5545566` at 2026-11-30 16:36 UTC. Direct GET to the Preview health/config endpoints was inaccessible through the current web fetch path. No authenticated smoke test was performed.
- PR #287 CI run #46463590061 and Quality run #46463590077 both completed with failure; each exposed `steps: null` and `logs_url: null`, so no source test/build/lint execution is evidenced.
- This branch uses `[skip ci]` commit messages to conserve Actions quota. No new workflow run was requested.
- Stable Preview shares Supabase with Production. No migration was applied, no write-capable Preview E2E was run, no Worker route flag was enabled and no Production/Preview data was modified.
- No business-owner approver or approval record exists. No commercial price, AI credit quantity or plan was published.

### User-only / operator-only prerequisite

A trusted database owner must independently verify and provision the business-owner allowlist row, then provision a one-use approval record containing the exact `approvalTerms` snapshot and evidence digest. The application deliberately has no endpoint for creating these records. Do not do this until commercial terms are explicitly approved and genuine isolated Preview DB validation is available.

### Next priorities

1. Reconcile existing invoice/payment registry and refund-ledger branches before adding duplicate tables or RPCs.
2. Add tenant-scoped Cashfree order-status readback and sandbox-only refund initiation/reconciliation with webhook signature/replay protection.
3. Port Node/Ollama durable reserve/settle/release onto the current Worker billing projection.
4. Continue AI CV analysis/matching only after consent, server-side candidate/requirement binding, redaction and retention controls are complete.
5. Design voice/video interview routes only with participant consent, recording access restrictions, retention and deletion controls.
6. Complete disposable PostgreSQL replay/rollback, real Node tests, build/lint and isolated Preview acceptance before enabling any write-capable Worker route.


## Billing invoice/refund registry and Cashfree order status — PR #290 (2026-12-01)

Review: https://github.com/recruitosapp-collab/RecruitOS/pull/290.  
Branch: `codex/billing-invoice-refund-registry-worker-20261201-r1`, child of PR #289's plan-catalogue branch.  
Backend order-status commit: `983e81307810de08bcb88f982719be0d91b49bdf`.

The branch reconciles the existing invoice/payment registry and append-only refund event ledger migrations/repository onto the current billing base; no duplicate billing tables or refund RPCs were added. It adds a read-only, tenant-scoped `recruitos_cashfree_read_order_status` RPC and Owner-only Worker GET `/api/billing/cashfree/orders/{order_id}` for subscription and AI top-up orders. The status route does not call Cashfree or mutate state; only signed webhook settlement RPCs can set `paid`. The Billing return UI now reads the exact order projection and handles the default-disabled route without assuming payment success.

Regression coverage was added for repository tenant/actor binding, owner revocation, cross-origin reads, disabled route reservation, malformed paths, UI return behavior, and SQL grants/read-only tenant filters. These test files are authored but have not been executed with the repository Node runner in this environment. No PostgreSQL replay, build, lint, provider request, payment, refund, deployment, secret change, or shared Preview write test occurred. PR #290 remains Draft; GitHub reported `mergeable=true` after the UI/docs commit. The UI/docs increment is commit `0392948792b19b06ef904b4c243e002a7ceae3c4`; this handoff note is committed separately. No merge or deployment occurred.

Next: implement sandbox-only refund initiation and provider outcome reconciliation against the existing append-only refund RPCs; then add invoice/payment/refund read UI after disposable PostgreSQL validation. Continue Node/Ollama durable reservation, CV/matching and consented voice/video interview work after billing correctness. Stable Preview still shares Production Supabase; no DB-writing Preview deployment or route enablement until genuine isolation is proven.

## Supabase migration version collision resolved (2026-12-01)

The plan-catalogue base branch contained two distinct files with version `20261130100000`. The Preview owner-setup reconcile migration has been renamed to `20261130105000_recruitos_preview_atomic_owner_setup_rpc_reconcile.sql`; its SQL body is unchanged and the original execution order is preserved (after the AI entitlement migration and before `20261130110000`). PR #290 includes the base correction through merge commit `20d43bf1b0f76553b3a0760daa4865c805f1b193`. The repository now has unique migration versions. No migration was applied. Remote migration history still needs read-only reconciliation before any apply, followed by disposable PostgreSQL replay/rollback.
