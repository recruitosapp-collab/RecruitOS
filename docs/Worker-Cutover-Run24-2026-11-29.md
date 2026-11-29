# RecruitOS Cloudflare / Render cutover status — Run 24

Snapshot: 2026-11-29 11:03 Asia/Kolkata. Read-only infrastructure inspection; no production changes.

## Integration source

- PR #188: `main` → `505466a09b54d913df7c9ef5a48410684de6827e`.
- 328 commits ahead, 0 behind; exact merge base is `b714c7a6840ca05a1760b106e3437d2c2667beba`.
- Open, Draft, GitHub mergeable; no merge commits.
- Integrated Public API/Data Migration dependency chain #245 → #246 → #247 → #249 by exact fast-forward ancestry.
- Selectively ported #251 active-owner membership checks into the same branch, preserving #247's submission conflict tests.
- Source PRs remain open; #248/#250/#252 AI billing stack is not integrated.
- PR #231 Cashfree sandbox guard is redundant: both gateway and test file blob SHAs match existing #188 content exactly.

## Worker consolidation

- One `worker.js` dispatcher and one `worker-api/routeConfig.js` registry.
- Eight route families: health, auth-session, documents, workspace, team, settings, data-migration, public-api.
- Data Migration precedes the broad Public API `/api/integrations` family.
- Disabled Data Migration returns a reserved 501; Public API/Data Migration paths cannot fall through to legacy Render proxy.
- No duplicate Data Migration matcher or second dispatcher.
- Worker modules in the #246 stack were source-scanned for Node built-in imports; the reviewed Worker modules and their shared billing/entitlement imports contain no `node:`/filesystem/process imports.

## Cloudflare production Worker — live settings

Account script: `recruitos`. Production subdomain is enabled.

- Active deployment version: `825ce64e-25af-46d2-b423-0546b0b0b0b8` (100% traffic).
- Deployment timestamp: 2026-11-25 08:04:02 UTC.
- `ASSETS` binding exists.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`: legacy fallback is still permitted.
- Production route-family flags are absent.
- `RECRUITOS_ALLOWED_ORIGINS` is absent, so native health cannot be enabled safely.
- Existing production binding names include Supabase URL/key, tenant ID, document encryption key, setup token and private-document bucket. Secret values were not read.
- Production has no native health flag and no dedicated webhook/Data Migration runtime configuration.

## Preview readiness

- Existing cutover scripts do not provide a valid isolated staging environment.
- `recruitos-cutover-pr188-20261128-run11` and `recruitos-cutover-staging-20261128-r11` lack `ASSETS`; secret-like values are typed as plain text placeholders rather than secret bindings.
- `recruitos-platform-preview` also exposes only plain-text placeholder Supabase bindings and has no `ASSETS`.
- Other smoke scripts inspected have no runtime bindings.
- Cloudflare preview bots report successful build/deployment for PR #246, #247, #249 and #251, but those reports do not prove authenticated HTTP, isolated Supabase, tenant isolation or frontend E2E. Direct preview HTTP was not accessible through the available web client.

## Render standby — live service

Service: `recruitos-api` (`srv-dbuut5jl550s73bocf9g`).

- Node runtime, branch `main`, one instance, unsuspended.
- Maintenance disabled, auto-deploy off, Free plan.
- Health-check path: `/api/health`.
- Current live deployment: `dep-dc09s6l6e07s73c4e5pg`, commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`.
- No service configuration or deployment was changed.

### Historical failure window

On 2026-11-18 between 18:29:44 and 18:54:05 UTC, six deployment attempts failed. Each build event succeeded; each deployment ended with `nonZeroExit: 1`, `evicted=false`. A later attempt at 18:57:30 UTC succeeded. The failure-window application log query returned no rows, so the exact runtime exit cause remains unknown.

Latest 24-hour Render logs/metrics returned no samples; actual upstream traffic volume remains unknown.

## Fallback and origin

- Hard-coded default origin remains `https://recruitos-api.onrender.com`.
- Exact HTTPS hostname allowlist and fallback guard remain in place.
- One generic upstream fetch remains behind the guard.
- Preview fallback requires a separate Preview API origin and tenant; the Worker injects the Preview tenant header and rejects client tenant override.
- Fallback has not been disabled.

## Release gates still open

1. Full `npm test`, Vite build and oxlint on a complete checkout.
2. Disposable PostgreSQL migration replay, rollback and concurrency/reconciliation tests.
3. Dedicated Preview Supabase project/key, Preview tenant, document encryption key, backup signing key, webhook encryption key/allowed-host policy, and real `ASSETS` build.
4. Auth/password compatibility and authenticated two-tenant isolation.
5. CRUD, billing, documents, private-file compensation, import/export, job recovery and frontend E2E.
6. Webhook DNS-pinned egress and a separately owned delivery dispatcher.
7. Verified Render rollback before any controlled fallback disablement.

No production DB writes/migrations, Preview-to-production data copies, production Cloudflare deployment/settings changes, Render mutations, source PR closures, force-pushes or Recruzant AI work occurred.


## Post-snapshot status update — 2026-11-29 05:39:20 UTC

GitHub now records PR #245 as merged by `recruitosapp-collab` at `2026-11-29T05:39:20Z`, with merge commit/head `a53e2d11101265868e45b8adf9facaa5c6f7ed25`. This commit was already an ancestor of the integration branch after the Run 24 fast-forward to #249; this automation run did not call a PR merge operation. The #245 source PR is therefore no longer open. PRs #246, #247, #249 and #251 remain open and Draft. No other source PR was closed by this run.


## Final live configuration recheck — 2026-11-29 05:45 UTC

Cloudflare `recruitos` settings expose only the production environment bindings; the settings object has no `preview` or `env` binding block, even though the Workers.dev subdomain reports `previews_enabled=true`. Production has `ASSETS`, `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`, Supabase URL/key, tenant ID, document encryption key, setup token and private-document bucket. It does not have `RECRUITOS_ALLOWED_ORIGINS` or any `RECRUITOS_WORKER_*_ROUTES_ENABLED` flag. Secret values were not read.

The `recruitos-platform-preview` script has production-named `SUPABASE_URL`/`SUPABASE_SECRET_KEY` as plain-text bindings plus production/Preview tenant placeholders and no `ASSETS`; the Worker Preview preflight therefore rejects it with `PREVIEW_PRODUCTION_BINDINGS_PRESENT`. The `recruitos-cutover-pr188` and `recruitos-cutover-staging` scripts also lack `ASSETS` and use plain-text placeholders for secret-like values. They are not accepted as isolated staging.

Render service was re-read: active, unsuspended, Node, `main`, one instance, auto-deploy off, maintenance off; latest live deployment remains `dep-dc09s6l6e07s73c4e5pg` at commit `f39904e4f33bd94b488033fe808fb56ef0f3e59a`. The 24-hour application-log query and HTTP/latency/CPU/memory/instance metric queries returned no samples. This does not establish zero upstream traffic.
