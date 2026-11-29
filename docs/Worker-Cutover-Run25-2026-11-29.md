# RecruitOS Cloudflare / Render cutover status — Run 25

Snapshot: 2026-11-29 11:56 IST. Scope: recruitosapp-collab/RecruitOS only.

## Integration PR

- PR: https://github.com/recruitosapp-collab/RecruitOS/pull/188
- Branch: codex/worker-cutover-integration-main-20261128-r11
- Base: main at b714c7a6840ca05a1760b106e3437d2c2667beba.
- Code head after selective archive-guard fast-forward: 4e7e5d4752b55af26c299f2f1e151f8f3ee3b065.
- Exact compare to main: 334 ahead / 0 behind; merge base equals main.
- PR #188 remains open, Draft and GitHub-mergeable. It is the single integration/release track.

## Selective P0 security integration

PR #254 adds bidirectional same-environment signed archive provenance:

- Preview-origin archive into Production is rejected with PREVIEW_ARCHIVE_TO_PRODUCTION_BLOCKED.
- Production-origin archive into Preview is rejected with PRODUCTION_ARCHIVE_TO_PREVIEW_BLOCKED.
- Same-environment imports remain permitted subject to owner authorization and authenticated target tenant.
- The new regression test asserts the Production-to-Preview rejection occurs before workspace mutation.
- Five source-level cases were executed against the exact committed validateArchiveProvenance function: Preview→Production blocked, Production→Preview blocked, Preview→Preview allowed, Production→Production allowed, and protected tenant identifier rejected. 5/5 passed. This is a focused V8 function harness, not the full Node test suite.

The #254 fast-forward was performed with force=false and expected old head 0ade86a3a43147a1968301ed05c05454950fc397. GitHub automatically marked #254 merged at 06:28:14 UTC because its base branch advanced to its head. No merge API was called; nevertheless this closed the source PR, contrary to the requested source-PR-preservation constraint. This was an unintended side effect of using a source PR head as the fast-forward target. Future selective ports should create new commits on the integration branch without advancing a source PR base to its head.

## Canonical Worker architecture

Current source contains:

- One worker.js dispatcher.
- One worker-api/routeConfig.js canonical method/path registry.
- Eight native route families: health, auth/session, documents/private files, workspace, team, settings, Data Migration and Public API.
- Data Migration is registered before the broader Public API /api/integrations family.
- Disabled Data Migration paths remain reserved and fail closed rather than reaching the legacy proxy.
- Public API paths are reserved from the legacy proxy.
- One generic legacy upstream fetch remains in worker.js.

The Worker still defines the hard-coded default origin https://recruitos-api.onrender.com. It validates HTTPS, exact allowed hostname, no credentials, no custom port and origin-only URL shape. The fallback remains behind the explicit disable flag and route-family reservation rules.

## Node-to-Worker parity

- Node server/index.js: 43 method/path combinations.
- Native Worker registrations for those Node routes: 24/43 (55.8%).
- Remaining 19: Platform Admin 9; backup/restore 2; billing/Cashfree 6; AI generation/models 2.
- Public API and Data Migration are additional Worker-only APIs, not counted as Node parity.
- Registration is not runtime acceptance; all release gates remain separate.

## Cloudflare production — read-only live snapshot

Connected account identity was verified as RecruitOS. Only GET operations were used.

Production Worker recruitos:

- Version 27, 100% traffic allocation, deployed 2026-11-25 08:04:02 UTC.
- ASSETS binding is present.
- RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false: legacy fallback is permitted.
- Native route-family flags are absent.
- RECRUITOS_ALLOWED_ORIGINS is absent.
- Production tenant, Supabase and encryption/setup bindings exist; secret values were not read.
- The Worker code still contains the hard-coded Render default origin.

Preview/staging script inspection:

- recruitos-app-migration-preview-20261128-r11b and r11c: no bindings.
- recruitos-cutover-pr188-20261128-run11: fallback disabled, but uses synthetic plain-text placeholders for Supabase, tenant, setup and encryption; no ASSETS.
- recruitos-cutover-staging-20261128-r11: synthetic placeholders, no ASSETS; several route flags are true but credentials are not valid.
- recruitos-platform-preview: production-named Supabase bindings/placeholders and no ASSETS; rejected by Preview production-binding collision guard.
- recruitos-cutover-public-path-smoke-20261128-r12 and recruitos-platform-preview-smoke-20261127: no bindings.

None is a valid authenticated, isolated current-head staging environment. No Cloudflare settings or deployments were changed.

## Render standby — live read-only verification

Service recruitos-api, ID srv-dbuut5jl550s73bocf9g:

- Node runtime, main branch, one instance.
- Unsuspended; maintenance mode disabled.
- Auto-deploy disabled.
- Health check path /api/health.
- Latest live deployment dep-dc09s6l6e07s73c4e5pg, commit f39904e4f33bd94b488033fe808fb56ef0f3e59a.

The last 24-hour Render query (2026-11-28 06:56:42 UTC to 2026-11-29 06:56:42 UTC) returned no application/request log samples and no HTTP count, latency, CPU, memory or instance metric points. This does not prove zero upstream traffic. The service remains active as standby; no Render settings or deployment were modified.

## Current PR dependency decisions

- #245 Public API foundation is merged; #246 Data Migration integration and #247 submission conflict guard remain open.
- #249 is stacked on #247 for active owner membership on Public API reads; #251 is stacked on #246 for Data Migration owner membership. Both remain open.
- #253 adds webhook receiver HMAC/replay-protection tests only; its branch is 8 ahead / 3 behind current #188 with merge base 0ade86a3a43147a1968301ed05c05454950fc397. Held until its test imports and package execution are verified.
- #248 → #250 → #252 is the Node AI reservation / entitlement / billing-owner migration chain. Held for disposable PostgreSQL replay, rollback, RLS and concurrency validation.
- #254 same-environment archive guard is integrated; GitHub auto-marked its source PR merged as recorded above.

## Validation

- Focused archive provenance source harness: 5/5 passed.
- Full npm test: not run.
- npm run build: not run.
- npm run lint: not run.
- Disposable PostgreSQL migration replay/rollback/concurrency: pending.
- Authenticated two-tenant Cloudflare E2E: pending.
- CRUD, billing, documents, imports/exports and frontend E2E: pending.
- Current container has no RecruitOS checkout or package.json; GitHub DNS resolution failed. The GitHub connector was used for source inspection and writes.
- No GitHub Actions dispatch, rerun or retry was performed.

## Cutover gates still required

1. Reconcile the 11 diverged Worker branches only through reviewed file-level ports.
2. Complete remaining 19 Node method/path gaps and document atomicity/private-file compensation.
3. Run full repository tests/build/lint from a complete checkout.
4. Replay and roll back migrations in disposable PostgreSQL; test RLS, grants, two-session concurrency and idempotent imports.
5. Deploy current-head isolated Cloudflare staging with dedicated Preview Supabase URL/key, tenant, encryption/setup keys and actual ASSETS.
6. Prove auth/password compatibility, tenant isolation, CRUD, billing, documents, imports/exports, webhook ingress/egress and frontend E2E.
7. Verify rollback to Render.
8. Only then disable fallback in controlled stages and verify rollback.

No production DB writes/migrations, Preview-to-production data copies, Render changes, Cloudflare production changes, force-pushes or Recruzant AI work occurred. Production has not switched to Cloudflare-only mode.
