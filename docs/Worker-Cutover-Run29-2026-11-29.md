# RecruitOS Cloudflare / Render cutover audit — Run 29

Repository: `recruitosapp-collab/RecruitOS` only. Current integration PR is [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188), based on `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.

## Integration

- Selectively ported the eight-file PR #264 Admin > API & Webhooks UI and legacy `x-tenant-id` rejection into #188 as commit `24bf676a47a70d2b2316b48137842758173dad0e`, parented directly to the prior #188 head `bac75d8d7efc07e1aede6740a02244d5a106fafa`.
- Source PR #264 remains open. No source branch fast-forward or merge was used.
- Added Run 29 ancestry and route-parity inventories. Current PR #188 branch head before this cutover note: `a4cec22c20e884892d1bdd78f3a3635054fb989b`.

## Worker architecture and route parity

- One `worker.js` dispatcher and one canonical `worker-api/routeConfig.js` registry.
- Eight current route groups: health, auth-session, documents, workspace, team, settings, data-migration and public-api.
- One generic Render upstream fetch remains behind the fallback guard.
- Node API parity: 24/43 method/path combinations (55.8%); 19 gaps remain: Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI models/generation 2.
- Exact 43-method inventory: [Run 29 route parity](cloudflare-api-method-parity-2026-11-29-run29.md).
- Full 205-PR / 287-branch census and 162 exact dependency edges: [Run 29 ancestry ledger](Worker-Open-PR-Ancestry-2026-11-29-run29.md).

## Cashfree blocker found

PR #267 reserves the entire `/api/billing/cashfree` family while its Worker flag is off. That includes `POST /api/billing/cashfree/webhook`, which already exists in Node `server/index.js:868`. The Worker returns 501 before the Node fallback, potentially shadowing the existing sandbox-only Node webhook. A blocking comment was posted on PR #267 (comment `7254563540`) requesting a split policy and regression test. PR #267 remains open/Draft and is not integrated.

The chain #263 -> #265 -> #266 -> #267 remains held for PostgreSQL replay/rollback, RLS/privilege and authenticated two-tenant Preview validation.

## Cloudflare configuration

Checked-in `wrangler.jsonc` has `previews: {}`, ASSETS binding for `./dist`, and explicit default-off Public API/Data Migration flags. No Preview env/ASSETS/Supabase/tenant/key bindings are declared there. Worker source still defaults to `https://recruitos-api.onrender.com`; origin override variables are read by code but are not declared in this config.

A RecruitOS-specific Cloudflare account connector was not available in this run. The only exposed Cloudflare Preview connector belongs to another product and was not used. Last recorded production snapshot (Run 27) was Worker version 27, legacy fallback permitted (`RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`), no native route flags and no `RECRUITOS_ALLOWED_ORIGINS`; this is historical, not a fresh live assertion. No production Cloudflare setting/deployment was changed.

## Render standby — fresh metadata

- Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`, is Node on `main`, one instance, unsuspended, maintenance off, auto-deploy off, Free plan, health path `/api/health`.
- Last live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, finished 2026-11-20 19:23:43 UTC; record last updated 2026-11-24 21:54:40 UTC.
- Six deployment attempts for commit `49da3a27bcbf6578707fc375585223d3f5024480` failed after build on 18 Nov; a later attempt for the same commit succeeded at 18:57:30 UTC. Failure-window logs unavailable; exact runtime exit cause unknown.
- Last 24h logs and HTTP/latency/CPU/memory/instance metrics returned no samples; traffic volume unknown. Direct health URLs were inaccessible via the available external fetch client, which does not prove the service is down.
- No Render settings or deployment were modified.

## Validation / release gates

- Full `npm test`, Vite build, oxlint, PostgreSQL replay/rollback, RLS/privilege and concurrent owner-revocation tests remain pending.
- Current-head authenticated Cloudflare staging is unavailable. Auth/password compatibility, two-tenant isolation, CRUD, billing, documents/private files, imports/exports, webhook ingress/egress, frontend E2E and rollback to Render remain unproven.
- Current head combined status was empty and commit-specific Actions run list returned zero runs. No manual Actions dispatch/retry/rerun was performed.
- Do not disable fallback until every acceptance gate and rollback is proven.

## Safety

No Production DB writes/migrations, Preview-to-Production copies, Render changes, Cloudflare production deployment/config changes, force-pushes or source-PR closures were performed in Run 29. No Recruzant AI work was performed.

Historical exception: an earlier Run 25 fast-forward unintentionally caused source PR #254 to be marked merged by GitHub; this remains documented and was not repeated.

**No production Cloudflare-only switch is claimed. Render remains standby; fallback remains enabled.**
