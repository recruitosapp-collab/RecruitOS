# RecruitOS Cloudflare cutover — Run 20 (2026-11-29)

**Repository:** `recruitosapp-collab/RecruitOS` only.  
**Integration PR:** [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188).  
**Base:** `main`, `b714c7a6840ca05a1760b106e3437d2c2667beba`.  
**Snapshot before this audit document commit:** `52a6ddb4d6c380611530802c56b1ae2d0995f96a`, 213 ahead / 0 behind main; PR Open, Draft and GitHub-mergeable.

## Run 20 code changes

### 1. Preview cannot use production API origin or tenant

The Worker preflight now rejects:
- Preview API origin equal to the configured production `RECRUITOS_API_ORIGIN` or default `https://recruitos-api.onrender.com`.
- Equal Preview and production tenant IDs after trim/case normalization.
- Existing production-named Supabase, encryption and setup bindings on Preview.
- Existing equal Supabase project/service-key collisions.

These checks run before health routes, native dispatch, legacy upstream fetch or static assets. The same preflight applies to paths that are not yet native Worker routes.

### 2. Node-compatible native API health is now registered (default-off)

The single canonical route registry now has a sixth route family:
- `health`: `GET /api/health`, flag `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`.
- Production requires `RECRUITOS_TENANT_ID` and `RECRUITOS_ALLOWED_ORIGINS`.
- Preview requires `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`.
- It does not require Supabase because Node's health route does not query storage.
- It checks Origin first, then trimmed `x-tenant-id` against the configured environment tenant, matching `server/index.js` and `server/tenantIsolation.js`.
- It deliberately does not enforce workspace suspension because Node explicitly excludes `/api/health` from `platform_workspace_controls`.
- Only GET returns `{ status: 'ok' }`; unmatched methods return Node-compatible 404 after Origin/tenant checks.
- Until the flag and required bindings are configured, the route remains on the normal guarded Node/Render fallback.
- `GET /api/edge-health` remains separate Worker-local liveness.

No production route flag or binding was changed.

## Focused current-source validation

A source harness compiled the actual committed `worker.js`, `routeConfig.js` and `legacyFallback.js`, then invoked the actual Worker entrypoint with isolated request/environment stubs.

**Worker entrypoint: 10/10 passed**
1. Production native health success.
2. Node-compatible Origin rejection.
3. Node-compatible configured-tenant rejection.
4. POST health returns 404.
5. Origin validation precedes unsupported-method response.
6. Origin validation precedes malformed trailing-slash response.
7. Preview health uses dedicated tenant/allowed-origin bindings.
8. Preview-to-production Render API origin collision fails closed.
9. Preview/production tenant collision fails closed.
10. Missing allowed-origin binding fails closed with 503.

**Route config: 5/5 passed**
- Health flag default-off.
- Production tenant/origin bindings.
- Preview tenant/origin bindings.
- Missing allowed-origin binding fails closed.
- POST is not an allowed health method.

The updated `worker.js`, `worker.test.js`, `worker-api/routeConfig.js` and `worker-api/routeConfig.test.js` all passed syntax compilation in the isolated source harness. These focused checks are not the full repository test suite.

## Route parity

Node `server/index.js`: 43 method/path combinations across 32 path templates.

Current Worker registry: **24 native registrations (55.8%)**. The remaining **19** Node combinations are:
- Platform Admin: 9.
- Backup/restore: 2.
- Billing/Cashfree: 6.
- AI generation/models: 2.

All six route-family flags remain default-off in source; production has no route flags configured. Generic document CRUD still requires accepted metadata/audit atomicity, private-file staging, compensation and recovery. The exact method table is in [cloudflare-api-method-parity-2026-11-29.md](cloudflare-api-method-parity-2026-11-29.md).

## Fresh ancestry snapshot carried forward

The Run 19 audit remains the current complete exact ancestry snapshot:
- 216 unique open PRs; 154 Worker/cutover-related matches.
- 191 exact parent-head/base-SHA dependency edges; 16 roots and 42 leaves in the related subset.
- 67 Worker/Cloudflare/cutover-named branches individually compared against main.
- 55 main-ancestor branches with exact main merge base and zero behind; 12 diverged branches with exact ahead/behind/merge-base tuples.

See [Run 19 ancestry ledger](Worker-Open-PR-Ancestry-2026-11-29-run19.md). No source PR was merged or closed. Data Migration #229 → #233 → #235 → #237 remains a separate stack based on an older PR #188 snapshot; port compatible modules/tests/migrations selectively, not by wholesale merge. Payment ledger/webhook #234 → #236 is also an exact dependency chain, not permission to create a second dispatcher.

## Live Cloudflare — read-only RecruitOS account inspection

No Cloudflare setting or deployment was changed.

- Production Worker `recruitos`: latest listed version `825ce64e-25af-46d2-b423-0546b0b0b0b8`, created 2026-11-25 08:04:02 UTC. `ASSETS` present. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false` (fallback remains permitted). No `RECRUITOS_WORKER_*` flags are configured, including the new health flag.
- Old PR preview `recruitos-cutover-pr188-20261128-run11`: fallback disabled but production-named credential bindings are present as plain-text synthetic values; no Preview-prefixed bindings and no `ASSETS`. Not valid current-head E2E.
- Old staging script `recruitos-cutover-staging-20261128-r11`: fallback disabled and the five existing native route flags set to true, but production-named bindings are present as plain-text values, no Preview-prefixed bindings, no health flag and no `ASSETS`. Not accepted as isolated current-head staging.
- Current PR #188 code has not been deployed to Cloudflare. Secret values were not read.

## Render standby — read-only

Service `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) remains Node/main, one instance, unsuspended, maintenance disabled, auto-deploy off, Free plan, health path `/api/health`. Latest live deployment remains `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`. Metrics and application/request logs for 2026-11-28 00:30 UTC through 2026-11-29 00:30 UTC returned no samples; this does not prove zero upstream traffic. No Render setting or deployment was changed.

The Worker retains one guarded generic upstream fetch and default origin `https://recruitos-api.onrender.com`, protected by exact HTTPS hostname allowlisting. Keep it for rollback until every staging gate passes.

## Remaining release gates

- Full `npm test`, Vite build and oxlint in a complete local checkout.
- PostgreSQL migration compile/replay/rollback/concurrency in a disposable database; no production migration.
- Current-head isolated Cloudflare deployment with dedicated Preview Supabase, tenant, encryption, setup and allowed-origin bindings plus a real `ASSETS` build.
- Password compatibility, authentication/session, two-tenant isolation, CRUD, billing/Cashfree, documents/private files, imports/exports, webhooks and frontend E2E.
- Observability and rollback to the live Render standby.

Keep PR #188 Draft. Do not disable fallback until every gate passes; then disable in controlled stages and verify rollback. No production DB writes/migrations, Preview-to-production data copies, Render mutations, source-PR closures, force-pushes or Recruzant AI changes.


## Run 20 follow-up — pin Preview legacy fallback to the isolated tenant

The Worker now requires `RECRUITOS_PREVIEW_TENANT_ID` before any Preview API fallback request. A caller-supplied `x-tenant-id` differing from the Preview binding returns HTTP 403 before upstream access. Accepted Preview fallback requests receive an injected `x-tenant-id` equal to the Preview binding, so the Preview Node process must validate that exact tenant against its own configured process tenant. A mismatched Preview backend therefore returns its Node tenant error rather than serving another tenant. The local `/api/edge-health` endpoint remains independent of API tenant configuration.

Focused actual Worker-entrypoint proxy harness: **5/5 passed** — missing Preview tenant blocks proxy, caller cannot select a different tenant, Preview tenant is injected when absent, a matching supplied tenant is preserved, and production fallback does not invent a tenant header. Full repository tests remain pending.
