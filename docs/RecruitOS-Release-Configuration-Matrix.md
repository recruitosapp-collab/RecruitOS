# RecruitOS Release / Configuration Matrix

Canonical source branch: `codex/recruitos-clean-consolidation-20261129`  
Matrix source snapshot before this live-evidence update: `89b0ecd8a66f655b6154c4fba5812c81690c0e02` (88 commits ahead of `main`, 0 behind).  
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
| Allowed origin | Live Production value not freshly inspected | Stable Preview URL in source config; live binding was absent in the inspected Worker settings |
| Supabase / tenant | Production environment; no values recorded here | Shared project has no isolated free branch. Live Preview production DB bindings were removed; only the non-secret Preview tenant reference remains. No Supabase data-plane binding is configured in checked-in Preview JSON |
| Auth / documents / workspace / team / settings | Production live flags not freshly inspected | Not enabled by checked-in Preview vars; do not assume usable |
| Data Migration / Public API | Production live flags not freshly inspected | Not enabled by checked-in Preview vars |
| Gemini / Cashfree | Production live flags not freshly inspected | Both explicitly false; no real payment/webhook |
| Production database | No change in this run | No Production DB access or data copy permitted |

## Preview source vars

`wrangler.preview.jsonc` sets:

- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`
- `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true`
- `RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED=false`
- `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED=false`
- `RECRUITOS_PREVIEW_ALLOWED_ORIGINS=https://recruitos-platform-preview.recruitos-app.workers.dev`
- `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`
- `ASSETS` bound to `./dist`

No secret values belong in this file or in chat. Inspect existing bindings in the RecruitOS Cloudflare account before requesting any Preview-only credential.

## Worker and document safety

- One `worker.js` dispatcher and one canonical `worker-api/routeConfig.js`.
- Nine native route families; 25/43 Node method/path combinations have native Worker registrations; 18 remain.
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
- Build configuration is saved, but no build has run yet. The next canonical-branch commit is expected to trigger the first build; its status and logs must be inspected before claiming a deploy.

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
- Full `npm test`, lint and Vite build were not run; no complete local checkout/dependency tree is available.
- The RecruitOS-specific Cloudflare connector was available and used against the RecruitOS account only. Read-only inspection found the existing `recruitos-platform-preview` Worker has `has_modules=true` but `has_assets=false`; therefore it is not a complete frontend deployment.
- The live Worker settings initially contained `SUPABASE_SECRET_KEY`, `SUPABASE_URL`, and the Production `RECRUITOS_TENANT_ID` as `plain_text` bindings. These three Production-bound bindings were removed from the existing Preview Worker. No secret values were read or emitted. The remaining live bindings are the legacy-fallback-disable flag, the approved Preview tenant reference, and an older AI-generation flag.
- The settings-only Cloudflare API update created deployment version `fa7d1f70-19ec-4999-8dde-627b48a92b78` (100% allocation). It did not upload canonical application code or frontend assets. The live settings still do not match the checked-in Preview config: the live binding set lacks `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED` and `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`; no `ASSETS` binding is present.
- Live HTTP verification is blocked by connector egress: requests to the Preview hostname are rejected before reaching the Worker; the web fetch path also reports the hostname inaccessible. Homepage, API health and login behavior are therefore unverified.
- Cloudflare reports Worker `usage_model=standard`; no paid service/plan was created or enabled. The account subscription/billing read required an interactive authorization step unavailable in this non-interactive run, so the existing account plan could not be independently confirmed. No usage-generating test or code upload was attempted.
- No partial Worker or placeholder asset upload was made. A complete canonical source checkout, dependency install, `dist/` build and Wrangler artifact are still required.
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
