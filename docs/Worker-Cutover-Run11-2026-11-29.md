# RecruitOS Cloudflare/Render cutover — Run 11 (2026-11-29)

## Integration

- Single release/integration PR: [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188).
- Branch: `codex/worker-cutover-integration-main-20261128-r11`.
- Base: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Current head: `4b2854eae152da686ae1b58abca71b7823a04d15`.
- Exact compare: 364 ahead / 0 behind; merge base equals main.
- PR #188 remains Open/Draft. No duplicate release PR, force-push or rebase.

## Selective PR #268 integration

Ported only the reviewed four-file Public API duplicate-query guard from [PR #268](https://github.com/recruitosapp-collab/RecruitOS/pull/268), without merging or fast-forwarding its source branch:

1. `worker-api/publicApiRoutes.js`: reject repeated `page`, `per_page`, `q`, `status`, `client_id`, `requirement_id`.
2. `worker-api/publicApiContract.test.js`: added event-registry/SQL/outbox/guide contract tests and duplicate-filter regressions.
3. `docs/RecruitOS-Implementation-Roadmap.md`: record the protection.
4. `docs/RecruitOS-Public-API-and-Webhooks.md`: document single-valued filters.

The source diff was checked against the exact PR branch: the implementation file differs only by the five-line duplicate-parameter guard, and the two documentation diffs are the expected one-line edits. The source branch was 4 ahead / 0 behind its original #188 base `dff287bc0527034171720f20397907ffa10b2061`. After the selective port, the source branch is 4 ahead / 4 behind the updated integration branch; the merge base remains that original #188 head. PR #268 remains open.

Four contents-API commits were created sequentially on the integration branch:
- `5c2bbad1542f1a6ee38aabe0fc0908f79b64bd79`
- `7577c36af6b8906ad652073f02772ac74049b340`
- `f7b30fd12fb945f3390d9ec25e7091c5a85f0a43`
- `25b9aa78f1d0b869d22bf8663658c0b2b55e3ae5`

## Local validation and Actions

- Node v22.16.0 focused harness: 3/3 passed (six duplicate-filter values including identical duplicates, valid single-valued filters, unknown parameter and invalid pagination).
- PR #268 source branch reports 8/8 focused source-contract assertions; its actual Node test file has not been executed as part of the full repository test runner.
- The full repository checkout/dependency tree was unavailable. Container `git ls-remote https://github.com/recruitosapp-collab/RecruitOS.git` failed because `github.com` DNS could not resolve. Full `npm test`, Vite build and oxlint therefore remain pending.
- The four branch file commits automatically triggered two PR workflows: RecruitOS CI run `46257806199` and Quality checks run `46257806148`. Both failed with a single job whose step list was empty; logs were unavailable. This is not evidence that tests/build/lint ran or failed. No manual dispatch or rerun was made. Future documentation-only commits use `[skip ci]`.

## Current Worker architecture and route parity

- One `worker.js` dispatcher and one canonical `worker-api/routeConfig.js` registry.
- Eight route groups: health, auth-session, documents, workspace, team, settings, Data Migration and Public API.
- No duplicate Data Migration path matcher.
- One generic Render upstream fetch remains behind the fallback guard.
- Node `server/index.js` contains 43 method/path combinations; native Worker registration covers 24 (55.8%). The remaining 19 are Platform Admin 9, backup/restore 2, billing/Cashfree 6, and AI 2.
- Exact inventory: [Run 11 route parity](cloudflare-api-method-parity-2026-11-29-run11.md).

## Next dependency stack

- PR #269: atomic Data Migration owner authorization and resumable private attachment recovery. Original base #188 head `dff287bc0527034171720f20397907ffa10b2061`, head `0094bb907267c2cee92581fab922dfeff2b967de`, 11 ahead / 0 behind original base. It is now 11 ahead / 7 behind current #188. Worker entrypoint and route registry are unchanged, but PostgreSQL replay/rollback, RLS, concurrent owner revocation, attachment recovery and two-tenant Preview E2E are not executed. Keep separate.
- PR #270: Gemini, durable AI credits, subscriptions/FIFO and Cashfree sandbox routes. Base #269 head `0094bb907267c2cee92581fab922dfeff2b967de`, head `218b33782eeb457b24fc6c09e953d2fc813ec9b4`, 3 ahead / 0 behind #269. It is 14 ahead / 7 behind current #188. Keep separate until #269 and its own chronological PostgreSQL, concurrency and authenticated Preview gates pass.
- PR #270's Cashfree route policy splits Worker-reserved checkout/top-ups from the Node-parity webhook. The webhook remains on the guarded sandbox-only Node fallback while the Worker flag is off; the global fallback kill switch still blocks it. This corrects the broad-family reservation risk identified in older #267, but is not yet integrated.

## Cloudflare configuration and staging

- The current integration `wrangler.jsonc` has `previews: {}`, `ASSETS` bound to `./dist`, and explicit default-off Public API/Data Migration flags. It does not declare a dedicated Preview environment with isolated Supabase URL/secret, Preview tenant, encryption/signing keys and origin allowlist.
- Source fallback default remains `https://recruitos-api.onrender.com`; the origin override is read in Worker code but is not declared in the current Wrangler config. One generic upstream fetch remains.
- A RecruitOS-specific Cloudflare account connector was not available in this run. The last historical production snapshot recorded Worker version 27 with legacy fallback permitted; it is not a fresh production read. No production Cloudflare settings or deployments were changed.
- No isolated authenticated current-head staging was accepted. Auth/password compatibility, tenant isolation, CRUD, billing, documents, imports/exports, frontend E2E and rollback remain release gates.

## Render standby — fresh read-only verification

Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`, workspace `tea-dbuj5hdg1s2s73c16n20`:

- Node web service, branch `main`, one instance, unsuspended, maintenance off, auto-deploy off, Free plan, Oregon region, health check `/api/health`.
- URL: `https://recruitos-api.onrender.com`.
- Latest deployment remains `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, live since 2026-11-20 19:23:43 UTC.
- 2026-11-22 event history records deletion of the old `production-readiness` branch and service branch change to `main`.
- Last 24-hour HTTP count, latency, CPU, memory, instance metrics and application/request logs returned empty datasets. This does not prove zero traffic. Direct health URL retrieval was inaccessible through the available external client; live HTTP health is not independently confirmed.
- Historical six 2026-11-18 deployment failures for commit `49da3a27bcbf6578707fc375585223d3f5024480` occurred after successful builds; a later attempt for the same commit succeeded. Exact failure-window runtime cause remains unknown.
- No Render setting, deployment, environment variable or resource was modified.

## Release gates

Do not disable fallback until current-head isolated Cloudflare staging proves all 43 Node route contracts or a documented compatibility decision, auth/password verification, two-tenant isolation, CRUD, billing/Cashfree sandbox, document metadata/private files, imports/exports/attachment recovery, frontend E2E, and rollback to this live Render standby. No production DB writes/migrations or Preview-to-production data copies.
