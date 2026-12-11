# RecruitOS Cloudflare / Render cutover — Run 27

Snapshot: Sunday 29 November 2026, 14:04 Asia/Kolkata. Scope: `recruitosapp-collab/RecruitOS` only.

## Integration PR

- [PR #188](https://github.com/recruitosapp-collab/RecruitOS/pull/188) remains the single main-based integration/release PR.
- Base `main` SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Integration branch: `codex/worker-cutover-integration-main-20261128-r11`.
- Source anchor before this report commit: `fd8870327ed54bb1c51b63a4c72c9ea92e52e9e8`.
- Exact compare at source anchor: 342 ahead / 0 behind; merge base equals main.
- PR was Open, Draft and GitHub-mergeable at the source anchor.
- This run adds documentation only; no Worker runtime, Cloudflare production or Render changes.

## Worker PR / branch ancestry

- GitHub REST pagination returned 237 open repository PRs.
- A title/head/base scoped filter found 194 Worker, Cloudflare, tenant, migration, webhook, billing, route, backup, document, workspace, session or auth-related PRs and 194 unique head branches.
- Exact parent-head / child-base SHA equality produced 149 dependency edges among that open-PR scope; 45 graph roots remain.
- Full table and exact SHAs: [Run 27 ancestry ledger](./Worker-Open-PR-Ancestry-2026-11-29-run27.md).
- No source PR was merged, closed or fast-forwarded by this run.

## Worker architecture

Current source verification:

- One `worker.js` dispatcher.
- One canonical `worker-api/routeConfig.js` registry.
- Eight registered families: health, auth/session, documents/private files, workspace, team, settings, data migration, public API.
- Data Migration is ordered before the broad Public API `/api/integrations` family.
- Data Migration routes are reserved while disabled; `/api/v1` and `/api/integrations` are Worker-only and cannot fall through to Render.
- One generic upstream fetch remains behind the fallback guard.

## Node route parity

- `server/index.js`: 43 method/path combinations.
- Native Worker registrations for those Node routes: 24/43 (55.8%).
- Remaining 19: Platform Admin 9; backup/restore 2; billing/Cashfree 6; AI models/generation 2.
- Public API v1 and Data Migration are Worker-only additions, not part of the 43 Node routes.
- Current source snapshot and exact 43-route table: [Run 27 route parity inventory](./cloudflare-api-method-parity-2026-11-29-run27.md).

### Important remaining authorization gap

Data Migration currently performs a separate `repository.assertOwner(actor.id)` preflight before later job/chunk/import RPCs. That is not atomic with the protected operation and leaves an owner-revocation TOCTOU window. PR #256 adds transaction-level authorized RPC wrappers, but it is based on an older integration anchor (common base `f16b5a142ff4df0efd7a00e26f8d6df184009cae`, 9 ahead / 5 behind current #188). Hold it until disposable PostgreSQL replay, rollback, RLS and concurrent owner-revocation tests pass. Then reconcile #259 attachment resumability and #260 AI generation in dependency order.

## Cloudflare production — read-only snapshot

RecruitOS Cloudflare account only; secret values were not read.

Worker script `recruitos`:

- Active version: 27, ID `825ce64e-25af-46d2-b423-0546b0b0b0b8`.
- Active deployment: `4146ca2d-2405-4c8d-a228-719352364bbf`, 100% traffic, created 25 Nov 2026 08:04:02 UTC.
- `ASSETS` binding present.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`: legacy fallback is permitted.
- No native route-family flags are bound.
- `RECRUITOS_ALLOWED_ORIGINS` is absent, so native health is not ready.
- `RECRUITOS_API_ORIGIN` and `RECRUITOS_API_ORIGIN_ALLOWED_HOST` are absent.
- Production tenant and Supabase bindings are present. Secret names are present but values were not read.
- Workers.dev subdomain and preview deployment support are enabled; this does not provide isolated Preview data/API bindings by itself.

The Worker source still declares `PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com'`. A production override exists in code (`RECRUITOS_API_ORIGIN` plus exact-host allowlist), but those bindings are absent, so the default remains the Render origin.

### Existing Preview scripts are not accepted as isolated staging

Read-only settings inspection of seven scripts found:

| Script | Fallback flag | Native route flags | Preview identity / data bindings | ASSETS |
|---|---|---|---|---|
| `recruitos-app-migration-preview-20261128-r11b` | Absent | None | None | No |
| `recruitos-app-migration-preview-20261128-r11c` | Absent | None | None | No |
| `recruitos-cutover-pr188-20261128-run11` | `true` (fallback disabled) | None | Production-named tenant/Supabase bindings; no Preview-prefixed bindings | No |
| `recruitos-cutover-staging-20261128-r11` | `true` (fallback disabled) | Auth, Documents, Settings, Team and Workspace all `true` | No Preview tenant, Preview API origin or Preview Supabase bindings | No |
| `recruitos-platform-preview` | `true` (fallback disabled) | AI Generation `true` | Preview tenant exists, but Preview Supabase URL/key and Preview API origin are absent | No |
| Smoke scripts | Absent or unusable | Partial | No complete isolated identity/data bindings | No |

**Credential handling warning:** the cutover PR188 and cutover-staging scripts expose bindings named `RECRUITOS_DOCUMENT_ENCRYPTION_KEY`, `RECRUITOS_SETUP_TOKEN` and `SUPABASE_SECRET_KEY` as `plain_text`, not `secret_text`. The platform-preview script also has `SUPABASE_SECRET_KEY` as `plain_text`. Values were not read. They may be placeholders, but must be treated as unsafe until verified; if any are real credentials, replace them with secret bindings and rotate them before use.

The staging script's five native flags are enabled while ASSETS, allowed origins and isolated Preview data bindings are absent. It is therefore not a valid authenticated or isolated staging environment. Fallback being disabled there does not prove native route parity; unported routes can return 501.

These scripts cannot prove current-head authenticated staging, tenant isolation or frontend E2E. No Cloudflare settings, secrets, versions or deployments were modified.

## Render standby — live read-only snapshot

Service `recruitos-api`, ID `srv-dbuut5jl550s73bocf9g`:

- Active, unsuspended; Node; branch `main`; one instance; Free plan.
- Maintenance disabled; auto-deploy off; health path `/api/health`.
- Latest live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`, created 20 Nov 2026 19:23 UTC.
- Six failed deployment attempts on 18 Nov for commit `49da3a27bcbf6578707fc375585223d3f5024480` ended `update_failed` after successful build events; a later attempt of the same commit became live. Failure-window app logs were unavailable, so the runtime exit cause remains unknown.
- App/request logs and HTTP/latency/CPU/memory/instance metrics for 28 Nov 08:30 UTC–29 Nov 08:35 UTC returned no samples. This does not prove zero traffic.
- Direct HTTP health could not be checked from this execution environment because external DNS resolution failed.
- No Render setting, deployment, suspension or deletion was performed.

## Validation and CI

Repository scripts from `package.json`:

- `npm test` — `node --test server/*.test.js worker.test.js worker-api/*.test.js`.
- `npm run build` — `vite build`.
- `npm run lint` — `oxlint`.

The current integration head had no combined status entries and no PR-triggered workflow runs. No GitHub Actions dispatch, rerun or retry was made. A local `git clone` failed because this environment could not resolve `github.com`; the Render health URL also failed DNS resolution. Consequently full local tests/build/lint and authenticated edge/frontend E2E were not run.

## Release gates

1. Complete PR #256 transaction-level owner authorization after disposable PostgreSQL replay, rollback, RLS and concurrent owner-revocation tests.
2. Reconcile #259 attachment resumability and #260 Worker Gemini generation after #256, without duplicate AI reservation migrations from #257/#248.
3. Integrate Platform Admin (9), backup/restore (2), billing/Cashfree (6) and AI models/generation (2) Node parity routes.
4. Complete document metadata/audit atomicity and private-file staging, compensation and recovery.
5. Run full repository tests, Vite build, oxlint and disposable PostgreSQL migration/concurrency tests.
6. Provision isolated current-head Cloudflare staging with dedicated Preview Supabase project/service key, Preview tenant, encryption/setup/signing/webhook keys and real ASSETS.
7. Prove password compatibility, authentication, two-tenant isolation, CRUD, billing, documents, imports/exports, webhook ingress/egress and frontend E2E.
8. Verify rollback to the live Render standby.
9. Only after every gate passes, disable legacy fallback in controlled stages and verify rollback.

**No production DB writes/migrations, Preview-to-production data copies, Cloudflare production changes/deployments, Render changes, source PR closures, force-pushes or Recruzant AI work occurred. Production has not switched to Cloudflare-only mode.**
