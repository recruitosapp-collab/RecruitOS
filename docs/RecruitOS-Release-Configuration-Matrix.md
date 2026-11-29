# RecruitOS Release / Configuration Matrix

Canonical source branch: `codex/recruitos-clean-consolidation-20261129`  
Current source snapshot: `50939eed93b766d8f3078f9e520bfd6b83f6e7ba` (143 commits ahead of `main`, 0 behind).  
Production branch: `main` only.

## Production vs Preview

| Setting | Production | Stable Preview |
|---|---|---|
| Git branch | `main` only | `codex/recruitos-clean-consolidation-20261129` |
| Worker | `recruitos` | `recruitos-platform-preview` |
| URL | Production hostname | https://recruitos-platform-preview.recruitos-app.workers.dev/ |
| Wrangler config | `wrangler.jsonc` | `wrangler.preview.jsonc` |
| Frontend assets | `./dist` via `ASSETS` | `./dist` via `ASSETS` |
| Legacy API fallback | Guarded for remaining Node routes; requires explicit HTTPS `RECRUITOS_API_ORIGIN` and exact `RECRUITOS_API_ORIGIN_ALLOWED_HOST` | Explicitly disabled; no Preview API fallback |
| Hard-coded Render origin | None in Worker source; Render hostnames are not a default | Preview policy rejects `*.onrender.com` origins |
| Health route | Live Production bindings not freshly inspected | `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true` in source config |
| Platform-admin status | `RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED=false` | `RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED=false` |
| Billing read routes | `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=false` | `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=false` |
| Allowed origin | Live Production value not freshly inspected | Stable Preview URL in source config; live binding was absent in the inspected Worker settings |
| Supabase / tenant | Production environment; no values recorded here | Shared project has no isolated free branch. Live Preview production DB bindings were removed; only the non-secret Preview tenant reference remains. No Supabase data-plane binding is configured in checked-in Preview JSON |
| Auth / documents / workspace / team / settings | Production live flags not freshly inspected | Not enabled by checked-in Preview vars; do not assume usable |
| Data Migration / Public API | Production live flags not freshly inspected | Not enabled by checked-in Preview vars |
| Gemini / Cashfree | Production live flags not freshly inspected | Both explicitly false; no real payment/webhook |
| Local Ollama compatibility | Explicitly unavailable on edge; no local provider | Explicitly reserved and fail-closed; no Render fallback for these two routes |
| Production database | No change in this run | No Production DB access or data copy permitted |

## Preview source vars

`wrangler.preview.jsonc` sets:

- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`
- `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true`
- `RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED=false`
- `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED=false`
- `RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED=false`
- `RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED=false`
- `RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED=false`
- `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED=false`
- `RECRUITOS_PREVIEW_ALLOWED_ORIGINS=https://recruitos-platform-preview.recruitos-app.workers.dev`
- `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`
- `ASSETS` bound to `./dist`

No secret values belong in this file or in chat. Inspect existing bindings in the RecruitOS Cloudflare account before requesting any Preview-only credential.

## Demo workflow correctness

- Interview metrics count only `Scheduled` records and accept `date`, `scheduledAt` or legacy `interviewDate` fields.
- Dashboard recent activity removes exact duplicates, filters invalid timestamps and keeps the newest five events.
- Interview scheduling includes an optional requirement selector and carries the selected requirement ID into the interview record.
- Collections accept only `Sent`, `Partially Paid` or `Overdue` invoices; a Draft-only workspace gets an explicit approve-and-send empty state.
- Vendor navigation count and directory use the same workspace vendor collection.
- Report metric formatting renders empty/non-numeric values as an em dash instead of `NaN`.
- Document writes use the API; private-file rollback logic is present, but live Preview storage acceptance is still pending.

## Worker and document safety

- One `worker.js` dispatcher and one canonical `worker-api/routeConfig.js`.
- Fourteen canonical route groups. There are 33 fully functional native Worker parity registrations out of 43 Node method/path combinations, two additional edge-only local-Ollama fail-closed handlers, and eight remaining functional/cutover gaps. The signed owner-only `GET /api/backup` export is native and opt-in; `POST /api/backup/restore` remains withheld. Billing routes are opt-in and disabled in both source configs: entitlements is member-readable, subscription/AI-ledger reads are owner-only, expired-trial GET persistence uses the tenant-locked owner RPC, and trial/Free-plan plus AI-ledger mutations remain source-only/gated. Paid checkout/verification is not native. No billing migration has been applied.
- `worker-api/apiOriginPolicy.js` requires explicit HTTPS origin/host allowlisting and blocks Render-hosted Preview origins.
- The legacy fallback remains generic and guarded for unported Node routes; it does not infer or default to Render.
- `worker-api/documentRoutes.js` tracks new private uploads, compensates when metadata persistence fails, verifies ambiguous writes against the tenant document snapshot, and retains objects if the write outcome cannot be verified.
- Data Migration owner checks use the granted verification RPC plus same-transaction `*_authorized` persistence wrappers.
- Shared Cashfree webhook event validation and bounded streaming body reads are present.

## Cloudflare Workers Builds — existing Preview Worker only

A free-first Workers Builds configuration is attached to the existing Worker tag for `recruitos-platform-preview`:

- GitHub source: `recruitosapp-collab/RecruitOS`.
- Watched branch for this **Preview Worker only**: `codex/recruitos-clean-consolidation-20261129`.
- `previews_enabled=false`: no branch-specific Preview Workers are created.
- Build command: `npm ci && npm test && npm run lint && npm run build`.
- Build image Node.js: `22.23.4`; automatic dependency install is disabled so the lockfile-driven `npm ci` runs once.
- Deploy command: `npx --yes wrangler@4.169.0 deploy --config wrangler.preview.jsonc`.
- The Wrangler config names the existing `recruitos-platform-preview` Worker. The repository's `main` branch remains the sole Production branch; this build configuration does not target the Production Worker.
- The existing RecruitOS build token was reused; no new token or Worker was created.
- Cloudflare documents a Workers Builds Free allowance of 3,000 build minutes/month, one concurrent build and a 20-minute timeout. No paid build plan was selected or enabled: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- The first three canonical-branch builds ran `npm ci` and `npm test` but stopped on test failures; the current build `78c7ea69-4332-43dc-b9ff-b6171dc20ad5` is queued for commit `ec6abdd8adb8aad59477f1d19b88ceac9cf57eb2`. No lint, Vite build or deploy has run for the current head.

The live Preview Worker currently has `has_modules=true` and `has_assets=false`. Its last 100% deployment, `fa7d1f70-19ec-4999-8dde-627b48a92b78`, was created by the settings-only safety update and is **not** a canonical application build. No frontend assets have been uploaded.

## Build and deployment path

1. `npm ci` from the exact canonical branch commit.
2. `npm test`.
3. `npm run lint`.
4. `npm run build` to produce the complete `dist/` asset tree.
5. `npx --yes wrangler@4 deploy --config wrangler.preview.jsonc` to the existing Preview Worker only.
6. Verify homepage, `/api/edge-health`, `/api/health` (including Worker runtime headers) and `/api/edge-config-health`.
7. Verify login, two-tenant isolation, CRUD, documents, imports/exports, billing sandbox and frontend E2E.

The existing `.github/workflows/recruitos-preview-deploy.yml` is manual-dispatch only, restricted to the clean branch, and runs tests, lint and build before deploying to the same Preview Worker. The Production workflow is manual-dispatch only, restricted to `main`, requires explicit confirmation and an explicit fallback origin. CI push checks are restricted to `main`. Do not dispatch while Actions quota/runners are unavailable.

The Production workflow is now manual-dispatch only, restricted to `main`, requires explicit confirmation, and validates the configured fallback origin before deployment. It was not dispatched.

## Current evidence and blockers

- Focused Node 22.16.0 tests for API-origin policy, private-file rollback, legacy scrypt password compatibility and platform-admin repository/route behavior: **25/25 passed**.
- Route integration regression tests were added but have not been run in the full repository runner.
- Full `npm test` ran in three Cloudflare Builds attempts and failed on source/test drift; the failures were progressively reduced to two stale assertions. The fourth attempt is queued. `npm run lint` and `npm run build` have not run because the test command did not pass.
- The RecruitOS-specific Cloudflare connector was available and used against the RecruitOS account only. Read-only inspection found the existing `recruitos-platform-preview` Worker has `has_modules=true` but `has_assets=false`; therefore it is not a complete frontend deployment.
- The live Worker settings initially contained `SUPABASE_SECRET_KEY`, `SUPABASE_URL`, and the Production `RECRUITOS_TENANT_ID` as `plain_text` bindings. These three Production-bound bindings were removed from the existing Preview Worker. No secret values were read or emitted. The remaining live bindings are the legacy-fallback-disable flag, the approved Preview tenant reference, and an older AI-generation flag.
- The settings-only Cloudflare API update created deployment version `fa7d1f70-19ec-4999-8dde-627b48a92b78` (100% allocation). It did not upload canonical application code or frontend assets. The live settings still do not match the checked-in Preview config: the live binding set lacks `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED` and `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`; no `ASSETS` binding is present.
- Live HTTP verification is blocked by connector egress: requests to the Preview hostname are rejected before reaching the Worker; the web fetch path also reports the hostname inaccessible. Homepage, API health and login behavior are therefore unverified.
- Cloudflare reports Worker `usage_model=standard`; no paid service/plan was created or enabled. The account subscription/billing read required an interactive authorization step unavailable in this non-interactive run, so the existing account plan could not be independently confirmed. No usage-generating test or code upload was attempted.
- No partial Worker or placeholder asset upload was made. Workers Builds now checks out the canonical GitHub branch and is configured to produce the complete `dist/` plus Worker modules; no successful artifact exists yet.
- GitHub Actions were not dispatched, retried or rerun.

## Render standby — fresh service metadata inspection

- Service: `recruitos-api` (`srv-dbuut5jl550s73bocf9g`)
- Workspace: `tea-dbuj5hdg1s2s73c16n20`
- Branch: `main`; runtime: Node; one instance; Oregon; Free plan.
- Suspended: no; maintenance: off; auto-deploy: off.
- Health path: `/api/health`.
- Latest live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- Event history records deletion of the old `production-readiness` branch and a service branch change to `main` on 2026-11-22.
- For the 24 hours ending 2026-11-29 17:38 UTC, application/request logs and HTTP request count, latency, CPU, memory and instance metrics returned no samples. This does not prove zero traffic or a healthy HTTP endpoint.

Keep Render active and unchanged until Preview acceptance, Production data/auth parity and rollback are proven. No DNS/traffic change, Production deployment, production migration, customer-data copy or real payment/webhook is allowed before those gates pass.


## 2026-11-30 execution update — free Preview build path

- Canonical branch: `codex/recruitos-clean-consolidation-20261129`; HEAD `ec6abdd8adb8aad59477f1d19b88ceac9cf57eb2`; 93 commits ahead of `main`, zero behind; 161 changed files. `main` remains the sole Production branch.
- Existing Worker: `recruitos-platform-preview`, tag `1cba8597456549d4854be33b59bf1901`. Workers Builds is connected to the existing Worker only and watches the canonical branch. `previews_enabled=false`; no extra Worker is created.
- Build: `npm ci && npm test && npm run lint && npm run build`; Node `22.23.4`; `SKIP_DEPENDENCY_INSTALL=1`; deploy: `npx --yes wrangler@4.169.0 deploy --config wrangler.preview.jsonc`. Documentation-only changes are excluded from build triggers.
- Existing build token was reused. No new token, Worker, paid build plan, paid Supabase branch or paid environment was created.
- Cloudflare Free Workers Builds limits are 3,000 build minutes/month, one concurrent build and 20-minute timeout. The account API reports `has_reached_build_minutes_limit=false`, refresh `2026-11-30T23:59:59.999Z`. The latest build remains queued; do not upgrade or repeatedly retry to bypass the concurrency/runner queue. See https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- Build history: `f5b94537-c445-40eb-88bb-4bca39dc3ee9`, `05588c6a-2a86-4355-9af5-331784689bd2`, and `7644a486-c057-4637-9aa3-4cea02c0aca8` stopped on test failures; `78c7ea69-4332-43dc-b9ff-b6171dc20ad5` is queued for the current HEAD. No build has deployed the canonical application.
- The existing Preview Worker still reports `has_modules=true`, `has_assets=false`. Its last 100% deployment `fa7d1f70-19ec-4999-8dde-627b48a92b78` was settings-only. Homepage, login and API health are not live-verified; no frontend assets have been uploaded.
- Existing Worker metadata still reports `usage_model=standard`; this setting was not changed. Cloudflare documents Standard as a Workers Paid usage model, while the Builds API separately confirms the Free build-minute allowance. The account's Worker billing subscription was not read in this non-interactive run; owner should verify the existing subscription before any increase in usage. No new spend or paid-plan activation was performed.
- Current source changes include the owner-only Data Migration UI, a forward-only AI entitlement period-validation migration `20261130100000`, fail-closed subscription period checks, and tests aligned to the canonical route registry and migration versions. No SQL migration was applied.
- Exact next task: allow the queued build to acquire the Free-tier concurrency slot; inspect its test output. If tests pass, allow lint/build/deploy to run, then verify the existing Preview homepage, `/api/health`, `/api/edge-health` and `/api/edge-config-health`. If it remains queued, continue source-level work without upgrading or dispatching another build.


## 2026-11-30 Run 11 implementation update

- Canonical branch HEAD at implementation snapshot: `f93e2a3ea2719da5e97cd72c32fe0947f5ff7bac`; 113 commits ahead of `main`, zero behind. One branch only; no clean consolidation PR has been opened.
- Added the `billing-read` Worker group and three Node-parity GET routes: `/api/billing/entitlements`, `/api/billing/subscription`, and `/api/billing/ai-ledger`. The flag is false in both Production and Preview source configs, so existing Node behavior remains active until explicitly enabled.
- Added tenant-scoped, bounded AI credit ledger reads to `worker-api/aiCreditRepository.js`. Subscription and ledger endpoints require the active workspace owner; entitlements requires an authenticated active tenant user. These handlers do not write on GET. Expired trial state is computed in the response but is not persisted from a GET request.
- Focused local validation: Platform Admin workspace/list/controls/audit/details harness 17/17; billing read-route harness 3/3; AI ledger repository read harness 2/2; route-family assertions 7/7; Platform Admin path matcher assertions 4/4; Wrangler JSON syntax 2/2. These are isolated Node harnesses; billing/Platform Admin harnesses use stubbed shared service modules. They are not the full repository test suite.
- Full `npm test`, lint and Vite build remain unverified. The local GitHub checkout attempt failed with DNS resolution for `github.com`; no GitHub Actions workflow was dispatched, retried or rerun.
- Stable Preview URL remains https://recruitos-platform-preview.recruitos-app.workers.dev/. The last previously recorded Worker deployment was settings-only version `fa7d1f70-19ec-4999-8dde-627b48a92b78` at 100% allocation, with `has_modules=true` and `has_assets=false`. This was not freshly rechecked in Run 11; homepage, API health, login and frontend behavior remain unverified.
- The last recorded Cloudflare Workers Builds queue item `78c7ea69-4332-43dc-b9ff-b6171dc20ad5` targeted the older `ec6abdd8` commit. Current build state was not inspected. The approved RecruitOS Cloudflare control-plane access was not available through the permitted connection in this run, so no upload or deployment was attempted.
- No migrations or RLS changes were applied. No production Worker/DB/DNS/traffic change, Render change, payment or webhook was made. New spend: **zero**.
- Next task: resume the free Preview build path for the exact latest canonical commit; inspect the existing RecruitOS Preview bindings and Workers Builds state through the approved account, then produce and deploy a complete `dist/` plus Worker artifact to the existing Preview Worker only. If that access remains unavailable, continue with the remaining 11 parity routes, starting with safe read-only backup metadata only after confirming its encryption/authorization contract.


## 2026-11-30 Run 12 implementation update

- Canonical implementation snapshot: `2dade5a1fed72d840feeb36bf40db5d287af80ff`; 149 commits ahead of `main`, zero behind. The only working branch remains `codex/recruitos-clean-consolidation-20261129`; no consolidation PR opened.
- Added source support for owner-only `POST /api/billing/ai-ledger`. The route requires same-origin JSON, limits the streamed body to 16 KB, accepts only creditsDelta/reason/idempotencyKey, derives actor ID from the session and uses a stable prefixed idempotency key. The repository verifies the returned tenant/actor/amount/reason/key against the immutable ledger row.
- Added source-only migration `20261130110000_recruitos_ai_credit_adjust_owner_atomic.sql`. It preflights the existing ledger and owner assertion, takes the tenant AI-ledger advisory lock, calls the owner assertion in the same transaction, rejects mismatched idempotency retries, and prevents the admin credit balance from becoming negative. It changes no RLS policies and has **not** been applied.
- The AI-ledger POST is reserved with HTTP 501 while the billing Worker flag is disabled; GET reads remain on the legacy rollback path while the flag is disabled. Do not enable this flag until disposable PostgreSQL replay/rollback and isolated Preview tenant validation pass.
- Reordered Platform Admin, backup, billing-read, Cashfree and AI-generation authentication so durable session lookup occurs before tenant user-store reads. Added regression tests for missing/expired sessions; no RLS or database migration was applied.
- Focused local tests actually run: migration source invariants **4/4** via Node 22.16.0; Platform Admin invalid/expired session ordering **2/2** via a custom Node harness against the fetched handler module. Repository/billing/routeConfig/Worker regression tests were added or updated but not run through the repository test runner.
- Route inventory now distinguishes 33 functional native routes, 2 edge-only fail-closed compatibility routes, 1 source-implemented-but-gated billing mutation and 7 remaining functional gaps. The 43 Node method/path inventory was refreshed against the exact current source blobs.
- Full `npm test`, lint and Vite build remain unverified. No GitHub Actions workflow was dispatched, retried or rerun. The execution environment still lacks a complete RecruitOS checkout and network-enabled dependency install.
- Stable Preview URL remains https://recruitos-platform-preview.recruitos-app.workers.dev/. No deployment was attempted; no Preview version or live homepage/API behavior was verified. RecruitOS Cloudflare account/API access and a reproducible local build environment remain unavailable in this execution.
- No SQL migration/RLS change was applied; no production Worker, shared database, DNS, traffic or Render change was made. No real payment/webhook activity. New spend: **zero**.
- Exact next task: run the added `aiCreditRepository`, `billingReadRoutes`, `routeConfig` and `worker` regression tests from a valid local checkout. Then complete the remaining safe billing route work, while keeping AI-ledger POST and the new migration disabled/unapplied until PostgreSQL/Preview gates pass. Continue pursuing the complete free Preview build only when the approved RecruitOS Cloudflare connection and build environment are available; do not retry the failed DNS path.


## 2026-11-30 hourly implementation continuation

- Canonical branch remains `codex/recruitos-clean-consolidation-20261129`; implementation snapshot `92a4e4ffc684a84ac9b253367367bba5e44ea0f3`, 156 commits ahead of `main`, zero behind. No consolidation PR opened.
- Added owner-authorized `POST /api/billing/ai-ledger` source route and atomic RPC migration `20261130110000_recruitos_ai_credit_adjust_owner_atomic.sql`. It is same-origin, bounded to 16 KB, session-actor-derived, idempotent and rejects mismatched retries/negative admin balance. Billing flag remains false; POST returns a reserved 501; migration not applied.
- Added `PATCH /api/platform-admin/workspaces/:id/controls` Worker route, repository RPC call and migration `20261130120000_recruitos_platform_admin_controls_atomic.sql`. The SQL transaction rechecks and locks the active global platform-admin row, locks the target agency and controls/settings rows, updates entitlement overrides and writes the legacy-compatible `update_workspace_controls` audit event atomically. Platform-admin flag remains false, so Node fallback remains the active path. Migration not applied; no RLS policy changes.
- Billing route now reuses the shared bounded `readJsonObject` parser instead of maintaining a duplicate body reader.
- Updated route inventory: 33 functional native Node-parity routes, 2 edge-only fail-closed compatibility routes, 2 source-implemented-but-gated mutations, and 6 remaining functional gaps (3 Platform Admin, 1 backup restore, 2 billing/Cashfree).
- Migration inventory: 37 SQL files, 37 unique 14-digit version prefixes, zero duplicate versions. Neither new migration was applied.
- Tests actually executed: platform-controls migration source-invariant Node tests **4/4** on Node 22.16.0. Earlier in this workstream, AI-credit migration source-invariant tests **4/4** and Platform Admin invalid/expired-session ordering harness **2/2** passed. A source-level assertion pass covered 19 controls/billing invariants. New platform-controls repository/route/route-config regression tests are committed but not yet run through the repository test runner.
- Full `npm test`, lint, Vite build and PostgreSQL replay/rollback remain pending. No GitHub Actions workflow was dispatched/retried. The environment still lacks a complete RecruitOS checkout and network-enabled dependency installation.
- Stable Preview URL remains https://recruitos-platform-preview.recruitos-app.workers.dev/. No upload/deployment was attempted; live Worker version, homepage and API health remain unverified. RecruitOS Cloudflare account/API access is not exposed in this execution.
- No production Worker, shared database, RLS, DNS, traffic or Render changes. No real payments/webhooks. New spend: **zero**.
- Next task: run the committed `platformAdminRepository`, `platformAdminRoutes`, `routeConfig`, `billingReadRoutes`, `aiCreditRepository` and Worker tests from a valid local checkout; validate both new SQL functions in disposable PostgreSQL without applying them to shared Preview/Production; then continue the next safe Platform Admin write route. Keep both new mutation flags disabled until Preview isolation and rollback are proven.


## 2026-11-30 hourly continuation — platform controls

- Canonical branch HEAD before this documentation refresh: `d9b72dd98e69cf68b90498a1dba14d8c829a9184`; 159 commits ahead of `main`, zero behind. No new branch or PR. Old PR #188 remains unchanged.
- Added source-only `PATCH /api/platform-admin/workspaces/:id/controls` through the existing platform-admin Worker route family. The route requires same-origin PATCH, bounded shared JSON parsing, durable session authentication, global-admin verification, and derives the actor email from the authenticated session. It rejects client-supplied actor fields and uses one repository RPC rather than multiple direct table writes.
- Migration `20261130120000_recruitos_platform_admin_controls_atomic.sql` rechecks/locks the active global platform-admin registry row and target agency, locks controls/settings rows, updates `platform_workspace_controls` and `workspace_stores.settings.billing.platformEntitlementOverrides.features`, and writes the legacy-compatible `update_workspace_controls` audit event in one transaction. Malformed existing settings/billing/override payloads now fail closed instead of being overwritten. RPC execute is granted only to `service_role`; no RLS policies are changed. Migration remains unapplied.
- Repository response verification now checks tenant ID, actor email, status, exact feature override content and audit UUID. The Worker platform-admin flag remains disabled, so the existing Node fallback continues. Do not enable until disposable PostgreSQL replay/rollback and isolated Preview E2E pass.
- Shared JSON parsing consolidated: `billingReadRoutes.js` now uses `readJsonObject` rather than a duplicate stream parser.
- Route parity: 33 functional native, 2 edge-only fail-closed, 2 source-implemented-but-gated mutations, 6 remaining functional gaps (3 Platform Admin, 1 backup restore, 2 billing/Cashfree).
- SQL inventory: 37 files, 37 unique migration version prefixes. No migration applied.
- Focused tests actually run: platform-controls migration source-invariant Node tests **4/4** on Node 22.16.0. AI-credit migration source-invariant tests **4/4** from the preceding task. The 19 source-level checks for billing/owner/RPC behavior passed before the final response-validation hardening. PlatformAdminRepository/Routes, routeConfig, billingReadRoutes and Worker regression tests are committed but not run via the repository test runner.
- Full `npm test`, lint, Vite build and PostgreSQL execution remain pending. No GitHub Actions workflow was dispatched or retried. The execution environment still lacks a complete RecruitOS checkout and network-enabled dependency install.
- Preview URL remains https://recruitos-platform-preview.recruitos-app.workers.dev/. No deployment/upload attempted; Worker version, homepage and API health not verified. RecruitOS Cloudflare account/API access remains unavailable here.
- No production Worker, shared DB, RLS, DNS, traffic or Render changes; no real payments/webhooks. New spend: **zero**.
- Next task: run the committed repository/route/routeConfig/billing/Worker tests from a valid local checkout. Then implement the next safe Platform Admin write route (`PATCH /api/platform-admin/workspaces/:id/plan`) with an atomic, audited RPC; keep its flag disabled until Preview tenant isolation and rollback are proven.


## 2026-11-30 execution update — atomic trial-expiry parity

- Canonical branch: `codex/recruitos-clean-consolidation-20261129`; HEAD `f19ac385b0fa329e3e52ba0d2a5518ecb725c6b5`; 183 commits ahead of `main`, zero behind. `main` remains the sole Production branch.
- `GET /api/billing/subscription` now persists an expired trial using the existing owner-checked, tenant-advisory-locked subscription RPC. The same transaction updates the settings snapshot and appends the matching `expired` audit event. A concurrent request re-reads committed settings instead of reporting a false conflict.
- The source-only migration `20261130140000_recruitos_owner_subscription_atomic.sql` accepts `expire_trial`, checks the database clock against `trialEndsAt`, preserves the trial end as `currentPeriodEnd`, and retains the service-role-only grant. It was **not applied**; no RLS or database changes were made.
- `server/subscriptionLifecycle.js` now preserves absent/null timestamps as `null` rather than converting them to the Unix epoch. Regression test added.
- Focused evidence: `node --test server/subscriptionLifecycle.test.js` **9/9 passed** on Node 22.16.0 in an isolated test directory with the exact source/test files and a minimal billing-plan fixture. Source harnesses passed for expired-trial persistence, fail-closed database outage (503), tenant/actor-bound RPC payload and concurrent expiry reconciliation. Billing/tenant regression test files parse; full repository runner was not available.
- Preview URL remains https://recruitos-platform-preview.recruitos-app.workers.dev/. No live Worker version was read, no complete frontend/Worker artifact was built or uploaded, and homepage/API health/login were not verified in this run.
- RecruitOS Cloudflare account/API access is not exposed in this execution. The only visible Cloudflare connector belongs to another project and was not used. GitHub Actions were not dispatched; the canonical head has no workflow runs and empty combined status.
- No production Worker, shared database, RLS, DNS, traffic or Render changes; no real payment/webhook activity; no Preview-to-production data copy. New spend: **zero**.
- Next task: resume the complete free Preview build/deploy using the existing RecruitOS account and Worker only. If access remains unavailable, continue with Cashfree sandbox webhook failure/idempotency tests and backup-restore transactional design; do not apply migrations or enable billing/restore flags before tenant-isolation and rollback gates pass.
