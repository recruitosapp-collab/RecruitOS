# RecruitOS Cloudflare / Render cutover — Run 14

**Run time:** 2026-11-29 20:01 IST. **Scope:** `recruitosapp-collab/RecruitOS` only.

## Integration release

- Single integration PR: [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188).
- Branch: `codex/worker-cutover-integration-main-20261128-r11`; base `main` SHA `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Run 14 code head: `e9c0c07eae29758d6e49b65158354e59da1c5607`; current PR branch head after the documentation-only ledger commit: `5439d3fe18f3277262ad6400d2aa3b8cd8c2dad5` (390 commits ahead / 0 behind).
- No duplicate release PR, rebase, force-push, source PR merge or source PR closure.

## Changes made

### Selective PR #275 Public API query preflight

PR #275 was exactly 8 commits ahead and 0 behind its stated base `f329d6dfb4e06ec8086f68a4d8d8c4f29c9241c0`. Five compatible files were ported as one-parent commit `c0153427df7bd61d0710bd545b30e453652a9e77`:

- Reject unsupported/repeated list query parameters before tenant-store construction.
- Reject pagination offsets above 500,000 before tenant reads.
- Require `candidates:pii:read` for candidate/submission text search.
- Keep OpenAPI and API documentation aligned.
- Source PR #275 remains open/Draft.

Focused extracted Node harness: 4/4 passed. The repository test runner was not available locally.

### Data Migration owner-verification grant correction

A source audit found a concrete privilege mismatch:

- `20261128160000_recruitos_public_api_credentials.sql` revokes service-role execution on `recruitos_assert_integration_owner(uuid,uuid)`.
- `20261129160000_recruitos_integration_owner_membership_check.sql` grants service-role execution on `recruitos_verify_integration_owner(uuid,uuid)`.
- The Data Migration repository preflight still called the revoked assertion function directly.

Commit `e9c0c07eae29758d6e49b65158354e59da1c5607` changes the repository preflight to the granted boolean verifier, requires an exact `true` result, maps `false` to 403, and preserves database errors. Repository tests were updated for true/false/500 behavior. This fix is now on #188. PR #276 still contains the old call and must carry this correction when its changes are eventually integrated.

## Latest open-PR / branch census

See [Run 14 exact ancestry ledger](Worker-Open-PR-Ancestry-2026-11-29-run14.md): 254 open repository PRs, 188 relevant PRs, 300 branches, 191 relevant branch refs, 157 exact parent-child SHA edges, 31 root PRs and 34 orphan relevant branch refs. Orphan branch comparisons show 21 main-based/zero-behind and 13 diverged branches.

## Worker architecture / route parity

- One `worker.js` dispatcher; blob `17cafc14ee8e00a15afb88aa2e7361077d109a48`.
- One canonical `worker-api/routeConfig.js`; blob `1da197eb2bf3e74cbb4068761355dff544c895ff`.
- Eight route families; no duplicate Data Migration matcher; one generic Render upstream fetch after native dispatch and fallback guard.
- `server/index.js` blob `885d5dd34fe1cff049478f4972e070bdd52223ec`: 43 explicit method/path combinations. The raw scan has 48 method/path condition lines because five are nested method checks under shared path guards; after collapsing those parent guards the inventory is 43 combinations.
- Native Worker registration: 24/43 (55.8%). Missing: Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI generation/models 2.
- Full table: [Run 14 route parity inventory](cloudflare-api-method-parity-2026-11-29-run14.md).

## Origin and fallback

- Worker source still defaults to `https://recruitos-api.onrender.com`.
- `RECRUITOS_API_ORIGIN` overrides the default only when its configured allowed-host validation passes; the override is not declared in checked-in `wrangler.jsonc`.
- Preview requests require separate `RECRUITOS_PREVIEW_API_ORIGIN`, allowed host and `RECRUITOS_PREVIEW_TENANT_ID`; the checked-in config has `previews: {}` and no separate Preview Supabase/tenant/encryption bindings.
- `legacyFallback.js` reserves `/api/v1` and `/api/integrations` even when Public API routes are disabled; Data Migration is separately reserved with `reserveWhenDisabled: true`. Other unported Node API routes retain the guarded generic upstream path.
- No RecruitOS-specific Cloudflare control-plane connector was available in this run. The last production version/fallback value is historical, not a fresh live assertion. No Cloudflare production configuration, secret or deployment was changed.

## Render standby — fresh read-only inspection

Service `recruitos-api`, `srv-dbuut5jl550s73bocf9g`, in confirmed workspace `tea-dbuj5hdg1s2s73c16n20`:

- Node runtime, branch `main`, one instance, Oregon, Free plan.
- `suspended=not_suspended`, maintenance disabled, auto-deploy off, health path `/api/health`.
- URL `https://recruitos-api.onrender.com`.
- Latest deployment `dep-dc09s6l6e07s73c4e5pg`, live on commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- Latest 24-hour event query: no events.
- Latest 24-hour app/request logs: no samples.
- Latest 24-hour HTTP request count, latency, CPU, memory and instance metrics: empty datasets. This does not prove zero upstream traffic or successful direct HTTP health.
- Deployment history still shows six 18-Nov failed deploys after successful builds (`nonZeroExit=1`, not evicted), followed by a successful deploy of the same commit. Exact failure-window runtime cause remains unknown.
- No Render settings, environment variables, deployment or standby state were modified.

## Validation and remaining gates

- Extracted Public API query-preflight harness: 4/4 passed.
- Worker/routeConfig/legacy fallback source inventory: inspected.
- Full `npm test`, Vite build and oxlint: not run; no complete checkout or `node_modules` is available, and GitHub DNS resolution from the local container fails.
- GitHub Actions: no workflow dispatch, rerun or retry. Run 14 commits use `[skip ci]`.
- Disposable PostgreSQL migration replay/rollback, RLS/grants, concurrent owner revocation, attachment recovery and export snapshot tests: pending.
- Isolated Cloudflare staging with dedicated Preview Supabase, tenant, encryption/signing keys, real ASSETS and allowed origins: not provisioned/accepted.
- Auth/password compatibility, two-tenant isolation, CRUD, billing, documents/private files, imports/exports and frontend E2E: pending.
- Render rollback rehearsal: pending.

## Release decision

Keep Render active as standby and keep the legacy fallback permitted. Do not enable the new Data Migration/AI/Billing route families, disable fallback, or claim Cloudflare-only production until the complete staging and rollback acceptance matrix passes.

No production DB writes or migrations, Preview-to-production data copies, Render changes, production Cloudflare changes/deployments, force-pushes or source PR closures occurred in Run 14. No Recruzant AI work was performed.
