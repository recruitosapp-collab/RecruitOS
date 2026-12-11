# RecruitOS Cloudflare / Render cutover — Run 13

Snapshot: 2026-11-29. This is a source and infrastructure audit; not a production cutover.

## Single integration PR

- PR #188: Open, Draft, GitHub mergeable.
- Base `main`: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Integration branch: `codex/worker-cutover-integration-main-20261128-r11`.
- Head: `eeaaafd8e7ba54b80c48ce89f82497107bfca696`.
- Compare: 383 ahead / 0 behind; merge base equals main.
- 136 changed files, 27,555 additions, 348 deletions.

## Run 13 implementation

Selectively ported PR #274's CSV spreadsheet formula-injection hardening to the existing #188 branch:

- All CSV headers and cells are checked for ASCII and full-width formula markers.
- Markers after leading whitespace, BOM and control characters are neutralized.
- Leading C0/DEL control prefixes are also prefixed with an apostrophe.
- Canonical `record_json` preserves original RecruitOS business values for round-trip import.
- XLSX remains explicit OOXML inline strings.
- Added two regression tests and a data-migration contract section.
- Source PR #274 remains open/Draft; no source branch merge or closure.

Commits: `f3c26bfc04be7cd01825f120e365d7b061938464`, `d5a8c203adecf474435eb64a109d5995be461a5c`, `56e13b725fa7a9750f728089cc16f045d2e168aa`.

Focused Node 22.16.0 harness: 13/13 formula-marker cases, 5/5 ordinary-value cases and 1/1 leading-control case passed. This is not the repository's actual test runner.

## Worker architecture and route parity

Current source blobs:

- `server/index.js`: `885d5dd34fe1cff049478f4972e070bdd52223ec`.
- `worker.js`: `17cafc14ee8e00a15afb88aa2e7361077d109a48`.
- `worker-api/routeConfig.js`: `1da197eb2bf3e74cbb4068761355dff544c895ff`.
- `worker-api/legacyFallback.js`: `494fb9c9c0a6c989fae21fdbf9c560a419ae102`.
- `wrangler.jsonc`: `333e381646b87de5620389827f0f03b328d84e51`.

One Worker dispatcher, one canonical route registry, eight route families, one generic upstream fetch behind the fallback guard, no duplicate Data Migration matcher. Node inventory: 43 method/path combinations; 24 native registrations (55.8%); 19 remaining (Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI 2).

## Render fallback and origin

The source still defaults to `https://recruitos-api.onrender.com`. The code supports `RECRUITOS_API_ORIGIN` and an exact allowed-host binding; the checked-in Wrangler config does not declare either override. The current Wrangler config has `previews: {}`, an ASSETS binding to `./dist`, and default-off Public API/Data Migration flags. It does not define a complete isolated Preview environment.

## Render standby — fresh read-only metadata, 2026-11-29 13:40 UTC

Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`:

- Node runtime, `main` branch, one instance, Oregon, Free plan.
- Unsuspended; maintenance disabled; auto-deploy off.
- Health path `/api/health`.
- Latest live deployment `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- A 22-Nov event records the old `production-readiness` branch deleted and service branch changed to `main`.
- Six 18-Nov deployments failed with `nonZeroExit: 1` after successful builds; a later deployment of the same commit succeeded. Failure-window logs were unavailable, so the runtime cause is unknown.
- 24-hour HTTP/latency/CPU/memory/instance metrics and app/request logs returned empty datasets. This does not prove zero traffic or live HTTP health.

No Render service setting, environment variable or deployment was modified.

## Cloudflare status

No RecruitOS-specific Cloudflare control-plane connection was available in this run. The last historical production snapshot showed Worker version 27 with legacy fallback permitted; it is not a fresh live assertion. No production Cloudflare settings, secrets or deployments were changed.

## Cashfree route policy review

The #270 source stack adds a `cashfree-billing` route family whose `reserveWhenDisabled` predicate reserves checkout and AI top-up paths but explicitly excludes the exact `/api/billing/cashfree/webhook` path. This keeps the existing Node sandbox-only webhook parity fallback reachable while the native Worker flag is off. A focused Node 22.16.0 route-policy harness passed 4/4 cases (checkout reserved, AI top-up reserved, exact webhook not reserved, nested webhook path reserved). #270 remains unintegrated pending #269's database/tenant acceptance gates.

## Validation

- Focused formula escaping harness: 19 assertions passed (13 formula markers, 5 ordinary values, 1 control-prefix case).
- Full `npm test`: pending.
- Vite build: pending.
- oxlint: pending.
- Disposable PostgreSQL migration replay/rollback, RLS/grants and concurrent owner-revocation: pending.
- Authenticated two-tenant Cloudflare Preview, CRUD, billing, documents, imports/exports and frontend E2E: pending.
- Render rollback rehearsal: pending.

The local container has Node 22.16.0 but no RecruitOS checkout or `package.json`; GitHub DNS resolution prevented cloning. No GitHub Actions workflow was manually dispatched, rerun or retried. All Run 13 documentation commits use `[skip ci]`.

## Cutover decision

Keep Render active as standby and keep legacy fallback permitted. Do not enable native route flags, disable fallback or claim production switched until isolated Cloudflare staging proves route parity, auth/password compatibility, tenant isolation, CRUD, billing, documents/private files, imports/exports, frontend E2E and rollback to Render.
