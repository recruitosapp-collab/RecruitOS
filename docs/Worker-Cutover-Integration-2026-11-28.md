# Worker cutover integration review — 2026-11-28

## Integration branch

- Base branch: `main`
- Exact base SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`
- Branch: `codex/worker-cutover-integration-main-20261128-r11`
- Scope: one small, main-based integration increment only — Worker health-route parity and an opt-in no-Render fallback guard.
- No source PR was merged, rebased, force-pushed, closed or rewritten.

## Repository and branch inventory

The open-PR search for `worker.js` returned 17 matches. The open-PR search for `worker-api` returned 100 matches; changed-file lists were checked to distinguish actual Worker/runtime changes from UI-only and Node compatibility changes. The repository branch search returned 57 branches with `worker` in their names. Each was compared against the exact current `main` ref.

### Branch ancestry against main

- 45 branches are ahead of main with merge base exactly `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind. Many are 100–600 commits ahead because they are stacked on long unmerged dependency chains; their trees are not independent feature increments.
- 11 branches are diverged and must not be fast-forwarded or cherry-picked blindly:

| Branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| `codex/worker-api-origin-hardening` | 2 | 14 | `0cd97f2836372dc1ab495c0718feb73c46d7b749` |
| `codex/worker-auth-session-routes` | 8 | 7 | `c0c2e4ff5eb0769bccf07afb0688b88a7efa70be` |
| `codex/worker-document-api` | 7 | 4 | `c48b519249a2c467da38671e75799c68a61b5c56` |
| `codex/worker-native-login` | 23 | 5 | `844b43e158036f92c7ba70dda871f8fa6e41b03e` |
| `codex/worker-password-compatibility` | 2 | 6 | `9eec0319f74ac692be08160dc9e5e212ae7a3e40` |
| `codex/worker-private-document-storage` | 7 | 9 | `6213e82fe23ce3970be7962d68431e0f17903bd3` |
| `codex/worker-session-store` | 3 | 8 | `651b3edc45803db6bd2fff5a0c914da281cb518a` |
| `codex/worker-settings-api` | 3 | 1 | `dc1c55e057bad5e3959deab03a0c4fb7a8de751d` |
| `codex/worker-supabase-tenant-store` | 3 | 10 | `da13155dd5d87ddb37da4762bd0fc71655c70c1d` |
| `codex/worker-team-read-routes` | 16 | 2 | `12140fa9835e581b6b1420c02e3e6257a7abf3e4` |
| `codex/worker-workspace-api` | 4 | 3 | `a417a537283ea4959e5bf259a9c57b60d063eabd` |

One searched branch, `codex/worker-billing-lifecycle-integrated-20261128`, could not be resolved by GitHub compare (404) and is treated as stale/unavailable, not as an empty or valid branch.

## Active dependency chains and conflicts

### Platform foundation / fallback / admin

- PR #115 is a direct child of main (122 commits, exact base SHA above); PR #119 is a direct child of #115 at its exact head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`.
- Platform/admin chain: #156 → #159 → #161 → #163 → #170 → #175 → #177 → #179 → #183 → #186 → #187. Each child base SHA was checked against its immediate parent head.
- PR #153 is a separate child of PR #145 and also edits `worker.js`, `routeConfig.js` and the fallback helper. Its current `worker.js` diff contains the invalid statement `if isApiRequest {` and references `isApiRequest` in the preview guard before its later `const` declaration. It is not safe to integrate wholesale.
- PR #156 contains a later fallback-guard implementation, but its branch includes a large upstream dependency chain. PR #188 ports only the small standalone helper/guard contract, not that branch's whole tree.
- PR #137 is a clean two-commit PR directly based on the exact main SHA. Its one-line `/api/health` alias and two tests are compatible and are included in PR #188.

### Core ATS/CRM and workspace conflicts

- #139 → #141 → #142 → #143 → #145 → #151; #184 is the Interviews UI child of #151.
- #151 and #186 both change `worker-api/workspaceRoutes.js` and `worker-api/tenantStore.js`. The final integration must preserve both `listPlacementRegistry` and `replaceWorkspaceWithAudit`; neither source branch was merged here.
- #165/#168 agreement registry and UI, #158/#162 invoice/collections reads/UI, and #171/#174 submission registry/UI form additional dependent read-side chains. UI flags remain default-off pending staging.

### AI / billing / Cashfree

- #157 → #160 → #164 → #167 → #169, with #172 → #176 for Cashfree AI-credit top-ups/raw-byte webhook verification and #173 → #180 → #182 → #185 for adjustment UI, Gemini model discovery and UTF-8 TXT extraction.
- #154 → #156 is a parallel AI/billing/fallback ancestry; it must be reconciled with the #157/#160 billing chain before the shared `worker.js` and route registry can be consolidated.
- #164/#173/#182/#185 all change Worker route registration/dispatch. #176 owns exact-byte Cashfree verification and must not be replaced with the general JSON reader.

### Privacy and public integrations

- #178 → #181 is the privacy-request chain; #181 modifies `worker.js`, `routeConfig.js` and Worker tests but remains default-off and its migration is unapplied.
- #186 → #187 adds public API/webhooks. #187 modifies `worker.js`, `routeConfig.js` and `wrangler.jsonc`, including a scheduled dispatcher. Its three SQL migrations are source-only; public reads still use compatibility snapshots, specialized normalized writes are not all wired to the outbox, and endpoint DNS-rebinding/egress controls remain release gates. It must be integrated only after the platform route registry and single scheduled-handler contract are reconciled.

## Included in this clean main-based increment

1. Route `GET /api/health` to the existing Worker health response, reusing PR #137's compatible behavior.
2. Add `worker-api/legacyFallback.js` and call it after all currently native handlers but before API-origin validation and upstream `fetch`.
3. Keep the Render origin and proxy code unchanged. The guard activates only when `RECRUITOS_DISABLE_LEGACY_API_FALLBACK === 'true'`; production remains on the current fallback until staging acceptance.
4. Add helper and Worker regression tests proving the explicit guard returns a no-store 501 and makes zero upstream calls, while native health remains available.
5. Add the route-parity inventory and this ancestry/compatibility review.

## Explicitly not integrated

- No wholesale branch or merge commit from any stacked PR.
- No `routeConfig.js` port yet: main does not contain it, and the open branches have overlapping route families, method-family matching, billing/public API registrations and a scheduled webhook handler that need one reviewed canonical dispatcher.
- No Platform Admin, billing/Cashfree, AI, privacy, public API, webhook, backup, registry UI or normalized registry migration code copied into this branch.
- No migration applied, no production Worker deployment, no route flag/secret change, no Render configuration change or deletion.

## Render standby evidence (read-only)

The exact Render service `srv-dbuut5jl550s73bocf9g` in workspace `tea-dbuj5hdg1s2s73c16n20` remains a live standby:

- Service name `recruitos-api`, URL `https://recruitos-api.onrender.com`.
- Branch `main`; Node runtime; one instance; not suspended; maintenance mode disabled.
- Auto-deploy is off.
- Latest listed live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, started 2026-11-20 and finished 2026-11-20.
- Service metadata last updated 2026-11-22. No service setting or deployment was changed.

## Release gates

Do not disable fallback in production or delete/suspend/modify the standby service until all Worker route families pass disposable staging: auth/session, tenant isolation, users/roles/audit, workspace CRUD, private documents and storage compensation, platform admin, billing/Cashfree, AI, imports/exports, normalized registry reads/writes, webhook delivery, privacy workflows, and frontend/browser E2E. Verify rollback by re-enabling the standby path before any final cutover. Do not claim production has switched until the production Worker configuration and smoke evidence confirm it.
