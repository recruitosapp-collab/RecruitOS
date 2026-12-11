# RecruitOS Worker ancestry and cutover audit — Run 19

**Snapshot:** 2026-11-29 (Asia/Kolkata), after Preview upstream/tenant preflight hardening.
**Repository:** `recruitosapp-collab/RecruitOS` only.
**Main SHA:** `b714c7a6840ca05a1760b106e3437d2c2667beba`.
**Integration PR:** [#188](https://github.com/recruitosapp-collab/RecruitOS/pull/188).
**Integration branch:** `codex/worker-cutover-integration-main-20261128-r11`.
**Current integration head:** `e2fbe535e751be6a907d72dfffb918f4f2498c8f`.
**Exact compare:** 200 ahead / 0 behind; merge base equals main. PR is Open, Draft and GitHub-mergeable; 50 files, +8,509 / -327.

## Run 19 code change

The Worker preflight previously checked Preview-vs-production Supabase, encryption and setup credential collisions, and native-route tenant collision in `resolveRequestTenant`. It did not apply tenant collision checks to paths that bypass native dispatch (including `/api/health`, `/api/edge-health` and not-yet-native paths), and it did not prevent Preview's fallback API origin from being configured to the production API origin.

The integration now:
- Rejects `RECRUITOS_PREVIEW_API_ORIGIN` when its URL origin equals `RECRUITOS_API_ORIGIN` or the default `https://recruitos-api.onrender.com`.
- Rejects equal `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_TENANT_ID` after trimming and case-normalizing.
- Runs these checks in the early Preview preflight, before health responses, API proxying or static assets.
- Keeps existing Supabase project/key, document-encryption and setup-token collision checks.
- Corrects the `/api/health` code comment: Node validates `x-tenant-id` against its configured process tenant and explicitly excludes `/api/health` from `platform_workspace_controls`; `/api/edge-health` remains Worker-local liveness.

Commits:
- Worker preflight: `37e6acb79b5e58812797339f33cadaf157f267cf`.
- Regression tests: `58931982f0b2b9ac4d6dd43603e22fe07cb3099d`.
- Isolation documentation: `e2fbe535e751be6a907d72dfffb918f4f2498c8f`.

Focused source-helper harness: 7/7 cases passed (default Render origin collision, configured production-origin collision, case-insensitive tenant collision, distinct isolated origin/tenant acceptance, shared Supabase project collision, production-named credential rejection, and distinct tenant/origin acceptance). Worker and worker test source both passed syntax compilation after import/export stripping. This is not the full repository test suite.

## Fresh open-PR census and exact dependency graph

GitHub REST pagination returned 216 unique open PRs (100 + 100 + 16). A keyword match across title, head and base for Worker/Cloudflare/Render/cutover/migration/webhook/Cashfree/billing/tenant terms found 154 related PRs.

Exact dependency edges were computed only when a child PR's `base.sha` exactly equalled another open PR's `head.sha`:
- 191 exact parent-head/base-SHA edges across the 216 open PRs.
- 16 roots and 42 leaves in the related-PR subset.
- These edges establish commit ancestry only; they do not prove semantic compatibility or passing tests.

Notable new exact dependency stacks:
- Data Migration: #229 → #233 → #235 → #237. #229 is based on an older PR #188 snapshot (`820a86f6a5b676b53ca992f8df49caf3b4461ebf)); #233, #235 and #237 are exact descendants. #237 adds Preview tenant-routing tests. Do not merge the stack wholesale into the current dispatcher; selectively port only after its Data Migration routes, owner-session auth, tenant context, attachment handling and source-manifest dependencies are reconciled.
- Payment ledger/webhooks: #234 → #236 (the base of #236 equals the head of #234). This chain is not a reason to import a second dispatcher.
- Public API detail reads and webhooks remain a separate stacked chain. Keep Public API bearer-key auth separate from internal owner-session Admin Data Migration.

## Fresh Worker branch ancestry — 67 branches

The repository had 254 branches across three GitHub REST pages. Filtering branch names for Worker, Cloudflare or cutover terms yielded 67 branches. Each of the 67 was compared individually against exact main SHA:
- 55 branches have merge base exactly `b714c7a6840ca05a1760b106e3437d2c2667beba` and zero commits behind main.
- 12 branches have independent merge bases and are diverged. They remain excluded from blind integration.

| Diverged branch | Ahead | Behind | Exact merge base |
|---|---:|---:|---|
| `codex/cloudflare-edge-health-route` | 2 | 11 | `7017a2a8e05f3e1eea9d2b910cceeff1cf89ebbd` |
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

One branch compare initially returned a transient remote disconnect; the retry succeeded and confirmed `codex/worker-native-fallback-guard-and-ai-route-registry-20261127` is 247 ahead / 0 behind main with main as exact merge base. No branch was updated, merged or closed during the audit.

## Canonical routing and route parity

Current PR #188 keeps one `worker-api/routeConfig.js` registry and one `worker.js` dispatcher, with five native families: auth/session, documents/private files, workspace, users/roles/audit, settings. No duplicate dispatcher was added.

The Node inventory remains 43 method/path combinations across 32 templates; PR #188 has 23 native registrations. `GET /api/health` deliberately remains Node-backed to preserve Node's configured-tenant `x-tenant-id` validation. Node explicitly skips workspace-suspension controls for that path. `GET /api/edge-health` is separate Worker liveness. Nineteen additional Node combinations remain unimplemented natively: Platform Admin 9, backup/restore 2, billing/Cashfree 6, AI 2. All five production native-route flags remain absent/default-off.

Generic document CRUD is still release-gated: metadata/audit and private-file staging, compensation and recovery are not yet accepted as one failure-safe transaction.

## Live Cloudflare configuration — read-only, RecruitOS account

Cloudflare account identity was verified as RecruitOS (not Recruzant). No Cloudflare settings or deployments were changed.

- Production script `recruitos`: latest listed deployment version `825ce64e-25af-46d2-b423-0546b0b0b0b8`, created 2026-11-25 08:04:02 UTC. `ASSETS` is present. `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false` (fallback remains permitted). No `RECRUITOS_WORKER_*` route flags are configured. Production Supabase/tenant/encryption/setup binding names are present; secret values were not read.
- Old PR preview script `recruitos-cutover-pr188-20261128-run11`: fallback disabled, but it has production-named credential bindings as plain-text synthetic values, no `RECRUITOS_PREVIEW_*` bindings and no `ASSETS`. It is stale and fails the current Preview isolation contract; it is not valid authenticated/frontend staging.
- Old staging script `recruitos-cutover-staging-20261128-r11`: fallback disabled and all five native route flags set to true, but production-named binding names are present as plain-text values, no Preview-prefixed bindings and no `ASSETS`. Do not treat it as accepted current-head staging. Current Worker Preview preflight will reject production-named bindings.
- No Worker domains were attached in the account's domains list. The production script remains workers.dev-hosted.
- Current PR #188 head `e2fbe535e751be6a907d72dfffb918f4f2498c8f` has not been deployed to Cloudflare. The production script remains on its 2026-11-25 version.

## Render standby — read-only

Service `recruitos-api` (`srv-dbuut5jl550s73bocf9g`) remains Node, branch `main`, one instance, unsuspended, maintenance disabled, auto-deploy off, Free plan, health path `/api/health`. Latest listed live deployment remains `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`. Render's event query for 2026-11-28 00:00 UTC through 2026-11-29 00:30 UTC returned no events. No Render setting or deployment was modified.

The Worker retains one guarded generic upstream fetch and default origin `https://recruitos-api.onrender.com`, with exact HTTPS hostname allowlisting. Keep this rollback path until the complete staging contract passes.

## Validation and release gates

- Focused Preview preflight helper harness: 7/7 passed.
- `worker.js` and `worker.test.js`: syntax compilation passed.
- Full `npm test`, Vite build and oxlint: pending; a complete local checkout/dependency tree is unavailable.
- PostgreSQL migration compile/replay/rollback/concurrency: pending; no migration was applied.
- Current-head Cloudflare authenticated edge tests and frontend E2E: pending; the old preview/staging scripts above are not valid current-head isolated environments.
- GitHub combined status for current head: no status entries; associated PR workflow runs: none. No manual Actions dispatch/rerun/retry was performed.

Keep PR #188 Draft. Before any fallback disablement, integrate the missing route families in dependency order, finish generic document CRUD atomicity and private-file compensation, validate disposable PostgreSQL migrations, deploy the current head with dedicated Preview Supabase/tenant/encryption/setup bindings and a real ASSETS build, prove password compatibility/auth, two-tenant isolation, CRUD, billing, documents, imports/exports and frontend E2E, then verify rollback to the live Render standby. No production DB writes/migrations or Preview-to-production data copies are permitted.
