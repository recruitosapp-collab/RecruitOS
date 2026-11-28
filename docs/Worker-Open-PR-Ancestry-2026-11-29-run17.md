# RecruitOS Worker ancestry and integration delta — Run 17

**Audit date:** 2026-11-29 (Asia/Kolkata).  
**Repository:** recruitosapp-collab/RecruitOS.  
**Main SHA:** b714c7a6840ca05a1760b106e3437d2c2667beba.  
**Integration PR:** [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188).  
**Integration branch:** codex/worker-cutover-integration-main-20261128-r11.  
**Integration head at the start of this audit:** ac03f7f7ceb08ba2177910130383b64d2ad6a6f8, 189 ahead / 0 behind; merge base is exact main. PR was Open, Draft and GitHub-mergeable.

## Branch inventory delta

A fresh GitHub branch search returned **63 Worker-named branches**; the next page was empty. Run 15's exact branch comparison covers 61 names (50 exact-main-ancestor branches and 11 diverged branches). The current search contains those same 61 names plus two new candidates:

| New branch | Exact head SHA | Ahead / behind main | Merge base |
|---|---|---:|---|
| codex/worker-main-data-migration-integration-20261129-r1 | ad54683d81788fd74f5a4e47e9421147f7e3a277 | 213 / 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |
| codex/worker-main-data-migration-integration-20261129-r2 | 780f4c736538d365c8d8df975f0b515ad22f4c8c | 211 / 0 | b714c7a6840ca05a1760b106e3437d2c2667beba |

Both new branches are main-ancestor branches but are **not** the current PR #188 head. They contain Data Migration modules, migrations, UI and route/dispatcher changes. Their exact comparison to current PR #188 head ac03f7f7ceb08ba2177910130383b64d2ad6a6f8 is:

| Candidate | Ahead of PR #188 | Behind PR #188 | Merge base |
|---|---:|---:|---|
| Data Migration r1 | 32 | 8 | 6608317303c1f0529a4ae37b74cfaf3855df8c4f |
| Data Migration r2 | 26 | 4 | 820a86f6a5b676b53ca992f8df49caf3b4461ebf |

The two candidates are also divergent from each other: r1 is 32 ahead / 30 behind r2, with merge base 6608317303c1f0529a4ae37b74cfaf3855df8c4f. **Do not merge either candidate wholesale.** r2 is closer to PR #188, but both are stale relative to its current health-parity changes and both change worker.js and worker-api/routeConfig.js. Selectively port only after route ownership, encryption/signing bindings, owner-session auth, tenant isolation, no-Render reservation and migration tests are reviewed.

## Current exact source-PR snapshots

The following PR metadata and main comparisons were freshly fetched during this run. All listed source PRs remain open; the head/base SHA values are exact GitHub values.

| PR | Head branch / SHA | Base branch / SHA | Ahead / behind main | Changed-file overlap with #188 |
|---:|---|---|---:|---|
| #151 | codex/placement-registry-read-api-20261127 / 0dfe41bc19922b1beee7690aa2c8a8cb2435b463 | codex/interview-registry-read-api / ce3b671a5d766088a08924b1702dcd78464fb2fb | 261 / 0 | 8 files, including tenantStore.js, workspaceRoutes.js and tests |
| #186 | codex/atomic-workspace-store-audit-20261128-r11 / 53a9bc5c9159a2d2aad3dabd5bba932be384d77f | codex/atomic-settings-store-audit-20261128-r11 / 73fe1351c1369ed3dae72b974d8ceb4770aea44c | 535 / 0 | 9 files, including workspace/tenant store, migration and tests |
| #187 | codex/open-api-webhooks-worker-foundation-20261128 / 6f04c9cd97a315e067e3cee4776b1de575094d85 | codex/atomic-workspace-store-audit-20261128-r11 / 53a9bc5c9159a2d2aad3dabd5bba932be384d77f | 610 / 0 | 7 files, including worker.js, routeConfig.js, tenant resolution |
| #194 | codex/integrations-data-migration-foundation-20261128-r1 / 034a1f59bf47aced920a73681ac1bee592a1cac2 | codex/admin-integrations-ui-20261128 / 0bf5fd032aee55a3eaf4040517f8115931f2a1ba | 684 / 0 | 6 files, including worker.js and routeConfig.js |
| #190 | codex/data-migration-jobs-foundation-20261128-r1 / 7fb45b6e2774b0514aec9da2c792dcb94b12a0ec | codex/worker-ai-resume-text-extraction-20261128-r1 / a2d51392b335a5c448516ba82eae57de7a6af180 | 553 / 0 | 6 files, including worker.js and routeConfig.js |
| #197 | codex/worker-ai-consent-grant-withdraw-20261128-r1 / d7f9fa696f41dc95e49ea47bca9a3ff418cef87c | codex/worker-ai-resume-text-extraction-20261128-r1 / a2d51392b335a5c448516ba82eae57de7a6af180 | 493 / 0 | 6 files, including worker.js, routeConfig.js, tests |

Exact dependency observations:

- PR #187's base SHA equals PR #186's head SHA: **#186 → #187 is an exact parent/child edge**.
- PR #194 and #193 share the same base branch/SHA codex/admin-integrations-ui-20261128 / 0bf5fd032aee55a3eaf4040517f8115931f2a1ba; they are siblings on Git ancestry, not direct parent/child. #194 extends the public API handler with Data Migration and must not be assumed to include #193's validation-contract commits.
- PR #190 and #197 share the AI resume extraction base SHA a2d51392b335a5c448516ba82eae57de7a6af180; they are siblings, not a single linear Data Migration/AI chain.
- PR #151 and #186 both modify worker-api/workspaceRoutes.js and worker-api/tenantStore.js, but have different parent branches. #151 adds a Placement Registry read view/RPC; #186 adds atomic workspace+audit persistence. Reconcile the placement read path with the atomic workspace handler; do not replace one file with either branch's full version.
- PR #187, #194, #190 and #197 all change the canonical Worker dispatcher and route registry. Their route modules can be selectively ported, but their worker.js/routeConfig snapshots cannot be merged over the current single dispatcher.

Additional open dependency snapshots fetched:

| PR | Head SHA | Base SHA | Note |
|---:|---|---|---|
| #222 | 6cb9c9562571fd665116625e81dc674b8a5ff537 | b1ee774595959eef80bb5774d20e47f2a10365fa | Submission detail/outbox; one commit |
| #223 | 83eef2692156e4dfd3578def305edf452eb7c75a | 00874e69dd8039d833e5eda6eb1dd8c4a1c3d27f | Preserve source CSV/XLSX rows in migration errors; nine commits |

The latest complete repository-wide open-PR census remains **Run 16**: 200 open PRs, 144 Worker/cutover-related matches, 170 exact parent-head/base-SHA edges, 30 roots and 54 leaves. Run 17 is a targeted branch/critical-dependency delta, not a claim that the full 200-PR census was repeated. See [Run 16 full ledger](Worker-Open-PR-Ancestry-2026-11-29-run16.md) and [Run 15 61-branch exact comparison](Worker-Open-PR-Ancestry-2026-11-29-run15.md).

## Integration decisions

1. Keep PR #188 as the single main-based release PR; it is currently 189 ahead / 0 behind main.
2. Keep the current one-registry/one-dispatcher implementation. Do not merge the route registry or Worker entrypoint from #187/#194/#190/#197 wholesale.
3. Selectively port #151 Placement Registry read support only after confirming its query module, SQL read RPC, RLS, fallback projection and atomic-workspace interaction with #186.
4. Keep #187 public API/webhook work separate until bearer-key authentication, outbox delivery, tenant resolution, rate limiting and no-Render reservation are reconciled into the canonical dispatcher.
5. Keep #194 as the preferred Admin Data Migration candidate over #190 only after exact base/schema reconciliation; r1/r2 are competing stale integration snapshots, not safe merge targets.
6. Keep #197 AI consent default-off until its consent repository, audit semantics and AI credit reservation dependencies are reconciled.
7. Preserve the 5 default-off native route flags. Documents remains release-gated for generic metadata/audit atomicity and private-file staging/compensation/recovery.

## API health parity correction in PR #188

A source review of server/index.js found that Node performs request tenant resolution and (when cloud persistence is enabled) workspace-suspension/control checks before returning GET /api/health. A local Worker alias would bypass those checks and falsely report API health during a suspended workspace or Node outage.

PR #188 now keeps GET /api/health and non-GET methods on the guarded Node/Render fallback path until a native Worker handler reproduces those semantics. Only GET /api/edge-health reports local Worker liveness. Regression tests were added; they have not been executed in a complete repository checkout.

## Validation and safety status

- Current PR #188 head after the health correction and documentation updates: ac03f7f7ceb08ba2177910130383b64d2ad6a6f8, 189 ahead / 0 behind, 48 files, +7,933 / -327, Open/Draft/mergeable.
- Combined status and PR-triggered workflow runs for that head were empty. No Actions dispatch, rerun or retry was performed; the commits use [skip ci].
- Full npm test, Vite build and oxlint remain pending because a complete local checkout/dependency tree was unavailable.
- Render recruitos-api (srv-dbuut5jl550s73bocf9g) was read-only verified active, Node/main, one instance, unsuspended, maintenance off, auto-deploy off. Latest live deploy remains dep-dc09s6l6e07s73c4e5pg at f39904e4f33bd94b488033fe808fb56ef0f3e59a.
- Five failed Render deployment attempts on 2026-11-18 ended update_failed; a later attempt for the same commit succeeded. Failure-window logs are unavailable, so the exact runtime cause remains unknown.
- Render logs and HTTP/latency/CPU/memory/instance metrics for 2026-11-28 00:00–22:26 UTC returned no samples; upstream traffic volume is unknown.
- The hard-coded Render default and one guarded generic upstream fetch remain. No Render settings/deployments or production fallback binding were changed.
- Current PR #188 head was not deployed to RecruitOS Cloudflare staging. The available Cloudflare connector is scoped to Recruzant Preview and was not used. No current-head edge HTTP, authenticated CRUD or frontend E2E is claimed.
- No production DB writes/migrations, Preview-to-production data copy, Render mutation, source PR merge/closure, force-push or Recruzant AI work occurred.
