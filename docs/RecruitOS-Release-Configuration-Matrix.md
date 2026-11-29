# RecruitOS Release / Configuration Matrix

Canonical source branch: `codex/recruitos-clean-consolidation-20261129`  
Matrix refresh source head: `fd6dd214e752fcb7a2cb4ae2cde783fc8280fbd7` (33 commits ahead of `main`, 0 behind).

## Production vs Preview

| Setting | Production | Stable Preview |
|---|---|---|
| Git branch | `main` only | `codex/recruitos-clean-consolidation-20261129` |
| Worker | `recruitos` | `recruitos-platform-preview` |
| URL | Production hostname | https://recruitos-platform-preview.recruitos-app.workers.dev/ |
| Wrangler config | `wrangler.jsonc` | `wrangler.preview.jsonc` |
| Frontend assets | `./dist` via `ASSETS` | `./dist` via `ASSETS` |
| Legacy Render fallback | Source still contains the Render origin/fallback; live flag was not freshly read in this run | Explicitly disabled in checked-in Preview vars |
| Health route | Production bindings not freshly inspected | `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true` |
| Allowed origin | Live value not freshly inspected | Stable Preview URL |
| Supabase / tenant | Production environment; no values recorded here | Dedicated Preview project/tenant bindings are not present in checked-in JSON; live bindings not inspected |
| Auth / documents / workspace / team / settings | Production live flags not freshly inspected | Not enabled by checked-in Preview vars; do not assume usable |
| Data Migration / Public API | Production live flags not freshly inspected | Not enabled by checked-in Preview vars |
| Gemini / Cashfree | Production live flags not freshly inspected | Both explicitly false; Gemini UI is present but backend generation remains disabled in Preview |
| Production database | No changes made | No Production DB access or data copy permitted |

### Checked-in Preview vars

`wrangler.preview.jsonc` sets:

- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`
- `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true`
- `RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED=false` (Gemini consent UI is committed, but generation is intentionally unavailable until Preview-only secrets and consent bindings are verified)
- `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED=false`
- `RECRUITOS_PREVIEW_ALLOWED_ORIGINS=https://recruitos-platform-preview.recruitos-app.workers.dev`
- `RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE=true`
- `ASSETS` bound to `./dist`

Do not put secret values in this file or in chat. Inspect existing bindings before requesting any Preview-only credential.

## Build and deployment path

1. `npm ci` (the canonical branch contains `package-lock.json`, lockfile version 3).
2. `npm run build` (produces the complete `dist/` asset tree).
3. `npx --yes wrangler@4 deploy --config wrangler.preview.jsonc`.
4. Verify the homepage, `/api/edge-health`, `/api/health` (including the Cloudflare Worker runtime header), and `/api/edge-config-health`.

The existing `.github/workflows/recruitos-preview-deploy.yml` is manual-dispatch only and targets this same Preview Worker. Do not dispatch it while GitHub Actions quota/runners are unavailable.

## Current evidence and blockers

- The Preview source config is prepared for a health-only deployment, but the Preview homepage and API health have **not** been verified live in this run.
- Direct Cloudflare upload was not attempted: no RecruitOS Cloudflare account/API connector is exposed in this execution. The only visible Cloudflare connector is for a different project and was not used.
- No complete local RecruitOS checkout/dependency tree is available, so a full `npm ci`, Vite build and complete repository tests/lint were not run.
- No partial Worker or placeholder asset upload was made.
- Current Node-to-Worker parity is 24/43; 19 method/path combinations remain. See `cloudflare-api-route-parity-inventory.md`.

## Render standby

- Service: `recruitos-api` (`srv-dbuut5jl550s73bocf9g`)
- Workspace: `tea-dbuj5hdg1s2s73c16n20`
- Branch: `main`; one Node instance; Oregon; Free plan.
- Suspended: no; maintenance: off; auto-deploy: off.
- Latest live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- In the 24 hours ending 2026-11-29 16:53 UTC, Render returned no service events, app/request log rows or HTTP/latency/CPU/memory/instance metric samples. This does not prove zero traffic or a healthy HTTP endpoint.

Keep Render active and unchanged until Preview acceptance, Production data/auth parity and rollback are proven. No DNS/traffic change, Production deployment, production migration, customer-data copy or real payment/webhook is allowed before those gates pass.
