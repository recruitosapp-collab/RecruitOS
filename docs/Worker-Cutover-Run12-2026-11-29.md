# RecruitOS Worker cutover — Run 12

**Snapshot:** 2026-11-29 18:02 IST  
**Scope:** recruitosapp-collab/RecruitOS only. No production cutover.

## Integration PR

- Single integration PR: #188, branch codex/worker-cutover-integration-main-20261128-r11.
- Base: main at b714c7a6840ca05a1760b106e3437d2c2667beba.
- Code head after the Run 12 selective port: 593f208d4d4f4ddf3bcaba1dece5a82e72bd45a8; exact compare at that snapshot: 367 ahead / 0 behind, merge base equals main.
- PR #188 remained Open/Draft and GitHub-mergeable. No force-push, rebase, duplicate release PR or source-PR closure was performed.

## Selective PR #271 port

PR #271 was based exactly on the then-current #188 head afb3688dc5bdb75e1692d450b7971515ca02d518 and its head was d1a7998376c4372bd9aaf8fbcb6f97e5d8a79f8e (6 commits ahead / 0 behind that base).

The four-file change was selectively copied as one new commit with parent exactly afb3688dc5bdb75e1692d450b7971515ca02d518:

- worker-api/publicApiRoutes.js — reject all query parameters on Public API detail GETs; decode IDs once; reject IDs over 256 characters, encoded path separators and control characters before tenant-store reads.
- worker-api/publicApiContract.test.js — regressions verify INVALID_QUERY / INVALID_ID and zero tenant-store reads for invalid requests.
- docs/RecruitOS-Implementation-Roadmap.md.
- docs/RecruitOS-Public-API-and-Webhooks.md.

Commit: 593f208d4d4f4ddf3bcaba1dece5a82e72bd45a8. Parent-to-head comparison confirmed exactly one commit and exactly these four changed files (15 additions / 4 deletions in the route module, 44 test additions, two documentation edits). The source PR #271 remains open and Draft; it was not merged or closed.

## Branch and PR ancestry

The REST census and exact dependency ledger are in Worker-Open-PR-Ancestry-2026-11-29-run12.md.

- 248 open repository PRs.
- 196 relevant open Worker/API/Cloudflare/tenant/migration/webhook/billing/auth/document/session/Supabase PRs.
- 146 exact parent-head / child-base SHA dependency edges; 50 graph roots.
- All 50 root PR heads were compared with main: 42 have the exact main merge base and zero behind; 8 are diverged.
- 294 repository branches; 188 relevant branch refs; 154 match unique relevant open-PR head refs; 34 are orphan refs without a matching open PR.
- All 34 orphan refs were compared with main: 21 have the exact main merge base and zero behind; 13 are diverged.
- Exact dependency edges use equality of parent.head.sha and child.base.sha, not branch-name inference.

## Active dependency stack

- #269 head 0094bb907267c2cee92581fab922dfeff2b967de is the exact base of #270.
- #270 head 218b33782eeb457b24fc6c09e953d2fc813ec9b4 is the exact base of both #272 and #273.
- Against the Run 12 integration head before the audit-document commits: #269 11 ahead / 10 behind; #270 14 / 10; #272 21 / 10; #273 19 / 10. Merge base: dff287bc0527034171720f20397907ffa10b2061.
- #272 adds strict Cashfree event-type/payment-status consistency and streaming byte limits. #273 rechecks workspace/document snapshot versions before export artifact chunks are persisted.
- Keep #269 → #270 → #272/#273 in dependency order. PostgreSQL replay/rollback, RLS/privilege, concurrency and authenticated isolated Preview tests remain outstanding.

## Worker architecture and route parity

- Current #188 source has one worker.js dispatcher, one canonical worker-api/routeConfig.js registry and eight native route groups.
- Data Migration is registered before the broader Public API integration family. No duplicate Data Migration path matcher was found.
- One generic legacy upstream fetch remains behind the fallback guard.
- server/index.js has 43 documented method/path combinations; current native Worker registrations remain 24/43 (55.8%). The PR #271 detail-query guard changes validation only; it adds no route registration.
- See cloudflare-api-method-parity-2026-11-29-run12.md.

## Validation

- A local Node 22.16.0 URL/parser harness passed 8/8 cases for valid detail IDs, unsupported query strings, duplicate query keys, encoded slash/backslash, NUL and overlong IDs. This is a focused parser harness, not execution of the repository's full test file.
- PR #271's source CI and Quality runs failed with empty job step arrays; no code test execution is evidenced.
- Current #188 head 593f208d had Quality and RecruitOS CI runs that also failed with empty job step arrays. No manual Actions dispatch, retry or rerun was performed.
- Full npm test, Vite build and oxlint remain pending. The container has Node 22.16.0, but git ls-remote failed because github.com DNS could not be resolved, so a complete local checkout/dependency tree was unavailable.
- No GitHub Actions quota was intentionally spent on manual runs.

## Cloudflare and Render

### Cloudflare

- Checked-in wrangler.jsonc has previews: {}, ASSETS at ./dist, and default-off Public API, Data Migration, Gemini and Cashfree flags. It does not define a complete isolated Preview environment with separate Supabase/tenant/encryption credentials.
- Worker source still defaults to https://recruitos-api.onrender.com; RECRUITOS_API_ORIGIN can override it, but the variable is not declared in this Wrangler file.
- A RecruitOS-specific Cloudflare control-plane connector was unavailable in this run. The prior production version/fallback snapshot is historical, not a fresh live read. No Cloudflare production settings, secrets or deployment were changed.

### Render standby

Service recruitos-api (srv-dbuut5jl550s73bocf9g) was freshly read in workspace tea-dbuj5hdg1s2s73c16n20:

- Active deployment, not suspended; Node/main; one instance; maintenance disabled; auto-deploy off; Free/Oregon; health path /api/health.
- Latest live deployment dep-dc09s6l6e07s73c4e5pg runs commit f39904e4f33bd94b488033fe808fb56ef0f3e59a, completed 2026-11-20 19:23:43 UTC.
- Event history confirms six 2026-11-18 deployment failures after successful builds; all ended with nonZeroExit: 1 and evicted=false. A later attempt for the same commit succeeded at 18:57:30 UTC. The precise application exit cause remains unknown.
- A 2026-11-22 event records deletion of the production-readiness branch and a branch change to main.
- Last 24-hour HTTP/latency/CPU/memory/instance metrics and application/request logs returned no samples; traffic volume and live HTTP health remain unconfirmed.

No Render settings, environment variables, deployments, suspension or deletion were changed.

## Safety

No production DB writes/migrations, Preview-to-production copies, production Cloudflare changes, Render changes, force-pushes or source-PR closures were performed in Run 12. No Recruzant AI work was performed.

**Production has not switched to Cloudflare-only mode. Legacy fallback remains permitted until route parity, auth, tenant isolation, CRUD, billing, documents, imports/exports, frontend E2E and Render rollback all pass in genuine isolated staging.**
