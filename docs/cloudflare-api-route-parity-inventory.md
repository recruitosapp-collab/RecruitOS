# RecruitOS Node / Cloudflare Worker API route-parity inventory

**Snapshot:** `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba` (2026-11-28 review).
**Sources:** `server/index.js` (Node compatibility API) and `worker.js` (Cloudflare entrypoint).

This inventory distinguishes the checked-in `main` baseline from the current main-based integration candidate in PR #188. Unmerged sibling PR code is not represented as deployed or enabled.

## Current Worker dispatch on main

The main Worker has five explicit feature-flagged native route families:

| Worker route family | Paths / methods dispatched | Required flag |
|---|---|---|
| Auth/session | `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/setup-status`, `GET /api/auth/session`, `POST /api/auth/logout` | `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED` |
| Documents/private files | `/api/documents` and `/api/documents/*` | `RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED` |
| Workspace | `/api/workspace` | `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED` |
| Team/users/roles/audit | `/api/roles*`, `/api/users*`, `GET /api/audit` | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED` |
| Settings | `/api/settings` | `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED` |

The Worker has a direct `GET /api/edge-health` endpoint for edge liveness. `GET /api/health` now has an opt-in native handler that mirrors Node's Origin allowlist and configured-tenant `x-tenant-id` checks; it remains on the normal Node/Render path until its flag and explicit environment bindings are configured. Node excludes `/api/health` from workspace-suspension controls; do not alias the two endpoints.

The main branch does not contain `worker-api/routeConfig.js`; route selection is currently explicit in `worker.js`. Each native family is default-off unless its binding is exactly `true`.

## Node API route matrix

| Node route family | Node methods and paths | Worker-native on main / PR #188 | Current gap |
|---|---|---|---|
| Health | `GET /api/health` | Yes, behind default-off `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`; otherwise Node/Render fallback. `GET /api/edge-health` is additive Worker-only liveness | Requires environment tenant and allowed-origin bindings; mirrors Node Origin and `x-tenant-id` checks; no workspace-suspension check |
| Auth/session | `GET /api/auth/setup-status`, `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` | Yes, behind auth flag | Full authenticated staging still required |
| Audit | `GET /api/audit` | Yes, behind team flag | Non-GET methods now return native 405; audit writes for team mutations are included in the atomic user/role RPC. Migration remains source-only and staging-gated |
| Roles | `GET/POST /api/roles`, `PATCH/DELETE /api/roles/:id` | Yes, behind team flag | Worker mutations now use atomic role+audit RPC with optimistic conflict handling; PostgreSQL replay and role CRUD E2E pending |
| Users | `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` | Yes, behind team flag | Worker mutations now use atomic user+audit RPC; membership reconciliation and durable-session deletion share the transaction. PostgreSQL replay and two-tenant CRUD E2E pending |
| Platform Admin | `GET /api/platform-admin/status`, `GET /api/platform-admin/workspaces`, `GET/PATCH /api/platform-admin/workspaces/:tenantId/controls`, `PATCH .../plan`, `PATCH .../trial`, `POST .../credits`, `GET .../audit`, `GET .../details` | No | Legacy Render path on main; open PR chain is not yet staging-accepted |
| Backup | `GET /api/backup`, `POST /api/backup/restore` | No | Keep separate; owner confirmed no customer data and no need for exporter polish absent new local assets |
| Billing | `POST /api/billing/cashfree/webhook`, `GET/POST /api/billing/subscription`, `GET/POST /api/billing/ai-ledger`, `GET /api/billing/entitlements` | No | Billing/Cashfree PR chain remains default-off and staging-gated |
| Settings | `GET/PUT /api/settings` | Yes, behind settings flag | Atomic settings + audit migration remains source-only and staging-gated |
| AI | `GET /api/ai/models`, `POST /api/ai/generate` | No | Node implementation calls local Ollama at `127.0.0.1:11434`; Cloudflare needs the separate Gemini implementation. No `/api/ai/extract-resume` handler exists on main |
| Workspace / ATS | `GET/PUT /api/workspace` | Yes, behind workspace flag | Relational registry views and atomic generic workspace integration must be reconciled with Core ATS siblings |
| Documents/private files | `GET/PUT/POST /api/documents`, `PATCH /api/documents/:id/retention`, `DELETE /api/documents/:id` | Yes, behind documents flag | Metadata/audit and Storage compensation still need full staging verification |

## Legacy fallback behavior

On main, any `/api` request not returned by an enabled native handler is sent to the configured API origin. Production defaults to the hard-coded `https://recruitos-api.onrender.com`; preview requires `RECRUITOS_PREVIEW_API_ORIGIN`.

PR #188 adds an opt-in guard after native dispatch and before origin validation or `fetch`:

- When `RECRUITOS_DISABLE_LEGACY_API_FALLBACK !== 'true'`, existing fallback behavior is unchanged.
- When the binding is exactly `true`, any still-unhandled `/api` path returns HTTP 501 `WORKER_LEGACY_FALLBACK_DISABLED` with `Cache-Control: no-store`.
- The guard does not block Worker-native routes such as `/api/edge-health`; `/api/health` uses the native handler only when its explicit flag and bindings are ready, otherwise it follows the normal API fallback.
- The guard is a staging/release gate, not a production cutover. Production binding remains unchanged and Render remains available as standby.

## Release gaps

1. Platform Admin native route chain and its SQL migration require disposable PostgreSQL replay, rollback and two-tenant authorization tests.
2. Generic workspace/settings/team atomic RPC migrations remain source-only until disposable staging verifies transaction rollback and concurrency.
3. Documents require authenticated upload/download, metadata/audit atomicity and post-commit Storage cleanup compensation.
4. Billing/Cashfree requires raw-byte signature verification, webhook replay/idempotency, subscription and AI-credit lifecycle staging.
5. AI models/resume extraction must use Worker-native providers; Node-only Ollama endpoints cannot be assumed available in Workers.
6. Public API/webhooks, privacy requests and normalized registry read APIs remain separate default-off sibling increments.
7. Full repository Node tests, Vite build, lint, authenticated CRUD, two-tenant isolation and frontend E2E must pass before disabling fallback.

No route flag, secret, production Worker, Supabase migration or Render setting was changed by PR #188.


## Fresh main-source parity audit — 2026-11-28 10:56 IST

Source refs: `server/index.js` blob `3c88910bdd8b1a3c3adacecf091836c0f36818ec`; `worker.js` blob `a62684bb4f5d2eeabd7a4af41b582a1a277b664f`; `wrangler.jsonc` blob `f31adcb3b83341f186f2500fd2a302f803942ca4`. Exact main SHA: `b714c7a6840ca05a1760b106e3437d2c2667beba`.

| Node API family in `server/index.js` | Node methods | Main Worker dispatch | Cutover status |
|---|---|---|---|
| `/api/health` | GET | Only `/api/edge-health` on main; #188 adds the health alias | Compatible port in #188 |
| `/api/auth/setup-status`, `/api/auth/setup`, `/api/auth/login`, `/api/auth/session`, `/api/auth/logout` | GET/POST | Native session handler behind `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED` | Implemented, flag/staging gated |
| `/api/audit` | GET | Team handler behind `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED` | Read path implemented, flag gated |
| `/api/roles`, `/api/roles/:id` | GET/POST/PATCH/DELETE | Team handler behind team flag | Atomic role+audit RPC adapter integrated; migration source-only; full staging still gated |
| `/api/users`, `/api/users/:id` | GET/POST/PATCH/DELETE | Team handler behind team flag | Atomic user+audit RPC adapter integrates membership reconciliation and session deletion; migration source-only; full membership/session E2E pending |
| `/api/platform-admin/*` | GET/PATCH/POST | No native handler on main | Open dependency chain; not integrated |
| `/api/backup`, `/api/backup/restore` | GET/POST | No native handler on main | Deferred; no customer data discovered/confirmed |
| `/api/billing/cashfree/webhook` | POST | No native handler on main | Cashfree source chain remains default-off and staging gated |
| `/api/billing/subscription` | GET/POST | No native handler on main | Billing source chain remains default-off |
| `/api/billing/ai-ledger` | GET/POST | No native handler on main | Billing/credit source chain remains default-off |
| `/api/billing/entitlements` | GET | No native handler on main | Billing source chain remains default-off |
| `/api/settings` | GET/PUT | Settings handler behind `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED` | Implemented in source chain; atomic migration not staged |
| `/api/ai/models`, `/api/ai/generate` | GET/POST | No native handler on main | Node uses local Ollama at 127.0.0.1; Worker Gemini chain not integrated |
| `/api/workspace` | GET/PUT (including query views) | Workspace handler behind `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED` | Base snapshot handler exists; registry-view and atomic-write siblings not integrated |
| `/api/documents`, `/api/documents/:id`, `/api/documents/:id/retention` | GET/PUT/POST/DELETE/PATCH | Document handler behind `RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED` plus Supabase and encryption bindings | Native source exists; Storage compensation and authenticated file E2E pending |
| `/api/v1/*`, `/api/integrations/*` | Not on Node baseline | No native group on main | #187/#191/#192/#189 chain; #188 reserves these paths from legacy proxy |
| `/api/privacy/requests/*` | Not on Node baseline | No native handler on main | #181 source-only and default-off |
| Import/export jobs | No dedicated native route on main | No native handler | #190 intentionally excluded from cutover pending actual need and owner scope |

### Dispatcher and fallback findings

- Main `worker.js` has one inline dispatcher for auth/session, documents, workspace, team and settings. Main does not contain `worker-api/routeConfig.js`; that file appears only in stacked branches. Do not run two registries or duplicate route handlers.
- Native handlers return before the fallback guard. The #188 opt-in guard runs after native dispatch and before origin validation/upstream fetch.
- Main still defaults production API traffic to `https://recruitos-api.onrender.com` when `RECRUITOS_API_ORIGIN` is absent. Preview uses `RECRUITOS_PREVIEW_API_ORIGIN` and fails 503 when absent. The fallback remains an intentional rollback path until staging gates pass.
- #188 now reserves `/api/v1` and `/api/integrations` with a Worker-only 501 before proxying, including encoded/case variants; segment-boundary checks avoid false positives such as `/api/v10` and `/api/integrations-extra`.
- Node-only Ollama URLs must not be copied into Cloudflare Worker code.


### Cutover reservation validation — 2026-11-28

PR #188 now blocks `/api/v1` and `/api/integrations` from the legacy proxy even before the native public API group is enabled. The matcher normalizes case, repeated separators, backslashes and up to four percent-encoding layers, then enforces a path-segment boundary. It does not over-reserve `/api/v10`, `/api/v1foo` or `/api/integrations-extra`.

Local validation: 9/9 Node tests passed for the exact committed fallback helper/test pair. An isolated RecruitOS Cloudflare Worker deployment was accepted (deployment `9e7811b4-aa0e-471c-927e-cd554160d1d5`, version `32dc8c14-d6a9-4497-863a-e4a7fa178dc5`, zero bindings). Public HTTP invocation remained inaccessible from the available clients, so edge execution remains unverified.



### Health payload compatibility note

`GET /api/health` has an opt-in native Worker handler. Node's exact contract is: reject disallowed Origin first; then validate `x-tenant-id` against the configured process tenant; do not apply workspace-suspension controls to this path; return `{ status: 'ok' }` for GET; other methods fall through to the Node 404. The Worker now reproduces those semantics behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`, requiring the environment-specific tenant and allowed-origin bindings. With the flag off or bindings missing, it remains on the normal guarded Node/Render fallback. `GET /api/edge-health` alone returns Worker-local liveness with `service` and `runtime` metadata.


## Clean main-based route registry consolidation — 2026-11-28

PR #188 remains the single main-based cutover integration branch. It now adds worker-api/routeConfig.js and changes worker.js to use one canonical route-family resolver plus one switch(routeConfig.group) dispatcher. The earlier inline path/method predicates have been removed from the Worker entrypoint. The public-path reservation and global fallback guard remain in worker-api/legacyFallback.js.

### Current native families on the clean main branch

All six route flags remain default-off. resolveEnabledRouteConfig() returns null when a flag is off, preserving the explicit legacy rollback path. When a family is enabled:
- missing required bindings return HTTP 503 before any upstream request;
- malformed/noncanonical or unknown nested paths in that enabled family return HTTP 404;
- unsupported methods return HTTP 405 with a path-specific Allow header;
- only one route group can dispatch the request.

| Family | Node/Worker path and method contract | Required Worker bindings |
|---|---|---|
| Auth/session | /api/auth/setup POST; /api/auth/login POST; /api/auth/setup-status GET; /api/auth/session GET; /api/auth/logout POST | Supabase URL, service-role key, tenant ID |
| Documents/private files | /api/documents GET/PUT/POST; /api/documents/:id/retention PATCH; /api/documents/:id DELETE | Common Supabase bindings plus document encryption key |
| Workspace | /api/workspace GET/PUT | Common Supabase bindings |
| Users/Roles/Audit | /api/users and /api/roles GET/POST; /api/users/:id and /api/roles/:id PATCH/DELETE; /api/audit GET | Common Supabase bindings |
| Settings | /api/settings GET/PUT | Common Supabase bindings |
| Health | `/api/health` GET is native behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`; `/api/edge-health` GET is direct Worker liveness; disabled/unready API health remains Node/Render-backed | Environment tenant + allowed-origin bindings; Node Origin/x-tenant-id parity; no suspension check |

worker-api/legacyFallback.js owns shared bounded path normalization and the permanent /api/v1 + /api/integrations reservation. It is shared by the route registry, so the Worker does not maintain a second path-normalization implementation.

### Deliberate compatibility behavior

- Route flags remain default-off in production.
- If an enabled handler returns no Response, PR #188 returns HTTP 501 WORKER_ROUTE_HANDLER_UNAVAILABLE with Cache-Control: no-store; it does not invoke a second Node/Render handler. The legacy path remains available only for API routes not owned by an enabled native family while the global fallback flag is not true. /api/v1/* and /api/integrations/* are always reserved from the Render proxy and return Worker-only 501 until their native implementation is integrated.
- The global RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true guard still runs after native dispatch and before origin validation/upstream fetch.
- /api/v1 and /api/integrations are reserved from Render even while their public API handler is not yet integrated.
- The hard-coded Render origin remains as standby; no production binding or deployment was changed.

### Remaining Node-to-Worker gaps

The clean main-based PR still does not integrate the stacked Platform Admin, backup, billing/Cashfree, AI, privacy, public API/webhook or import/export handlers. These are not represented as native handlers in this registry yet. Do not mark route parity complete. The owner confirmed there is no customer production data, so no heavyweight backup export/restore workflow or production data transfer is a prerequisite. However, synthetic import/export E2E remains a cutover gate if the product data-migration feature is in release scope. PR #190 and #194 are competing implementations; do not integrate both. PR #194 plus #196 is the preferred candidate after tests, but is not yet integrated.

### Source-stack reconciliation notes

- PR #187 introduces a broader routeConfig.js on top of the Platform Foundation stack. Its AI-billing and billing-read route groups overlap on /api/billing/entitlements and /api/billing/ai-ledger; resolve one explicit owner/precedence contract before porting those groups.
- PR #151 and #186 both change workspaceRoutes.js and tenantStore.js; preserve both Placement Registry reads and atomic Workspace+Audit persistence when the dependency chain is integrated.
- PR #153 remains excluded until its current Worker entrypoint syntax/declaration-order defect is fixed.


Build-phase configuration counts and applied migration versions are preserved in docs/RecruitOS-Build-Phase-Config-Snapshot-2026-11-28.md. The snapshot contains counts only; no row payloads, identities, filenames, object keys or secrets.


Current clean integration PR checkpoint: #188 is based on main at b714c7a6840ca05a1760b106e3437d2c2667beba and remains Open/Draft/Mergeable. Use live PR metadata for the current head; no production route flags or fallback settings were changed.


## Run 11 cutover parity checkpoint — 2026-11-28 13:00 IST

Source baseline: `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`. Node route surface was re-read from `server/index.js` (1,350 lines; API dispatch begins around line 521). The route families present in Node are:

- Health: `GET /api/health`.
- Auth/session: setup status, setup, login, session and logout.
- Audit: `GET /api/audit`.
- Platform Admin: status, workspace listing, controls, plan, trial, credits, audit and workspace details.
- Users/Roles: collection reads/creates and item updates/deletes.
- Backup: `GET /api/backup`, `POST /api/backup/restore`.
- Billing/Cashfree: webhook POST, subscription GET/POST, AI ledger reads/writes and entitlements GET.
- Settings: GET/PUT.
- AI: models GET and generation POST. The Node model/generation implementation calls local Ollama at `127.0.0.1:11434`; this implementation is not portable to Cloudflare and must not be copied literally.
- Workspace: GET/PUT.
- Documents/private files: collection GET/PUT/POST, retention PATCH and item DELETE.

### Clean main-based Worker parity

PR #188 is the single clean main-based cutover branch (119 commits ahead, 0 behind at the 18:15 IST checkpoint; head `a18ad1ad706de03450ea573b896bae6ace3a2da2`). It adds one canonical `worker-api/routeConfig.js` and one `switch(routeConfig.group)` dispatcher in `worker.js`. The five native families on this branch are auth/session, documents/private files, workspace, users/roles/audit and settings. Health is a direct Worker response. Route flags remain default-off.

The global fallback guard remains opt-in and runs after native dispatch but before origin validation/upstream fetch. The branch permanently reserves `/api/v1` and `/api/integrations` from the Render proxy, returning no-store 501 until their native handlers are integrated. This reservation is not equivalent to a public API implementation.

### Still missing from the clean branch

- Platform Admin routes and workspace controls.
- Backup/restore routes (kept separate from the no-customer-data portability decision until their security and restore-compensation tests are proven).
- Billing, Cashfree webhook and subscription lifecycle.
- AI models/generation, credit lifecycle, consent and resume extraction.
- Privacy request APIs.
- Public API v1 and webhook delivery/egress.
- Tenant-scoped import/export jobs. These are a product capability and remain a staging acceptance item if included in release scope; no Preview-to-production transfer is permitted.

### Cross-stack route ownership to preserve

- PR #187 and PR #197 share common base `09ad1bf5d185ca62aee1c692d3513f1a4b0ad047` but diverge. Both replace `worker.js` and `routeConfig.js`. Their resolvers prefer exact method matches before path-family fallback. Preserve one registry/dispatcher and test the overlapping GET/POST contracts for `/api/billing/ai-ledger` and `/api/billing/subscription`.
- PR #195 is a child of #193 and adds an exact-host webhook egress allowlist. Integrate only after the public API/webhook chain and egress tests are reconciled.
- PR #151 and #186 diverge from common base `ce3b671a5d766088a08924b1702dcd78464fb2fb`; both modify `workspaceRoutes.js` and `tenantStore.js`. Preserve Placement Registry reads from #151 and atomic Workspace+Audit persistence from #186.
- PR #190 and #194 are competing import/export implementations. Both add `20261128100000_recruitos_data_migration_jobs.sql` and `worker-api/dataMigrationRoutes.js`, but #190 creates a separate `/api/data-migration` route group while #194 delegates `/api/integrations/data-migration` through the public integrations family. Do not merge both. #194 plus child #196 (bounded XLSX decompression/worksheet dimensions) is the preferred single candidate, pending tests and isolated staging.
- PR #153 current head remains parse-invalid (`if isApiRequest {`, plus use before declaration); excluded until corrected.

### Validation state

Run 11 static source checks: 10/10 passed against exact committed Worker/route-registry/fallback/test blobs; Worker, routeConfig and legacyFallback source parsed in the V8 harness. Full repository Node tests, Vite build and oxlint were not run because a full private checkout/dependency tree was not available locally. Existing PR-triggered CI for #188 reports failure for both RecruitOS CI and Quality checks; job-log retrieval returned 404 and job step summaries were empty. No Actions rerun was requested.

No new RecruitOS Cloudflare deployment was performed in this run: the only Cloudflare connector exposed in this session is explicitly for Recruzant Preview and was not used. Existing isolated RecruitOS preview evidence remains deployment-only; HTTP edge invocation has not been proven.

The exact Render service remains active standby. See the integration ledger for fresh service/deploy/metrics evidence. Production Worker settings and database were not modified.


## Bounded Worker JSON request bodies — selectively integrated from PR #175

The clean main-based integration now uses one shared `worker-api/readJsonBody.js` streaming parser in the existing five native platform handler families. Only the body-reader changes were ported; PR #175's unrelated Core ATS, candidate retention, login-throttle and route-entrypoint changes were not copied.

| Route family | Body limit |
|---|---:|
| Auth/session | 16 KiB |
| Users/Roles | 16 KiB |
| Settings | 100 KiB |
| Workspace | 10 MB |
| Documents/private files | 24 MB |

The reader rejects malformed `Content-Length`, oversized declared or streamed bodies, invalid UTF-8, malformed JSON and non-object JSON. It cancels the stream as soon as the byte limit is exceeded. The two role mutations that previously used unbounded `request.json()` now use the same 16 KiB reader.

Focused parser tests are included in the normal `npm test` glob. The team route test asserts oversized role/user requests return 413 before any persistence write. These tests still require execution in a complete repository checkout; the parser-only local harness result is recorded in the cutover ledger when available.


## Normalized global fallback guard

When `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, the global guard now recognizes case-variant, percent-encoded, encoded-separator and repeated-separator API prefixes using the same bounded normalization as route resolution. Unknown/noncanonical API paths return no-store 501 before static-asset handling or upstream fetch. This prevents malformed API paths from receiving an SPA response during a future controlled fallback-disabled stage.

## Remaining Render dependencies — default branch inventory

- `worker.js`: hard-coded `https://recruitos-api.onrender.com` standby origin, `RECRUITOS_API_ORIGIN` override and one generic upstream fetch.
- `.github/workflows/cloudflare-production-deploy.yml` in PR #188: manual workflow_dispatch only, required boolean confirm_cloudflare_only, job restricted to main, then npm ci, npm test, npm run build, Worker deploy and /api/health plus /api/edge-health checks. The deleted production-readiness trigger/checkout and direct Render preflight curls are removed in this PR branch. This workflow has not been dispatched and does not constitute production cutover.
- `worker.test.js`: explicit fallback regression assertion.
- README, recovery documentation, online launch checklist and production launch plan still describe Render as the current API runtime.

The hard-coded HTTPS Render origin and generic upstream fetch remain intentionally available as rollback until isolated staging gates pass. The production deployment workflow has been converted to manual, main-only, explicit-confirmation release in this PR branch; it remains unexecuted.


### Final team-body scan

The five existing native route modules now contain zero direct `request.text()` and zero `request.json()` calls. Auth/session, documents, settings, users/roles and workspace all delegate to the shared bounded streaming reader. This includes the remaining Role PATCH branch that was found during a post-integration scan.
## Run 11 — route-parity and dispatcher recheck (2026-11-28 15:02 IST)

The authoritative Node baseline was re-read from server/index.js, blob 3c88910bdd8b1a3c3adacecf091836c0f36818ec (1,350 lines). The route families present on main are:

| Node family | Exact main paths/methods | PR #188 Worker state |
|---|---|---|
| Health | GET /api/health | Local Worker response; additive runtime metadata |
| Auth/session | GET /api/auth/setup-status, GET /api/auth/session, POST /api/auth/setup, POST /api/auth/login, POST /api/auth/logout | Native, default-off |
| Audit | GET /api/audit | Native GET, default-off |
| Roles | GET/POST /api/roles, PATCH/DELETE /api/roles/:id | Native, default-off |
| Users | GET/POST /api/users, PATCH/DELETE /api/users/:id | Native, default-off |
| Platform Admin | GET /api/platform-admin/status, GET /api/platform-admin/workspaces, GET/PATCH /api/platform-admin/workspaces/:id/controls, PATCH .../plan, PATCH .../trial, POST .../credits, GET .../audit, GET .../details | Not integrated |
| Backup | GET /api/backup, POST /api/backup/restore | Not integrated; exporter polish deferred because no customer production data was found/confirmed |
| Billing/Cashfree | POST /api/billing/cashfree/webhook, GET/POST /api/billing/subscription, GET/POST /api/billing/ai-ledger, GET /api/billing/entitlements | Not integrated |
| Settings | GET/PUT /api/settings | Native, default-off |
| AI | GET /api/ai/models, POST /api/ai/generate | Not integrated; Node uses local Ollama, Worker needs its own provider |
| Workspace | GET/PUT /api/workspace | Native, default-off |
| Documents/private files | GET/PUT/POST /api/documents, PATCH /api/documents/:id/retention, DELETE /api/documents/:id | Native, default-off |

Main's Node GET /api/workspace has no view= query branches. Registry query variants in Core ATS sibling PRs are additional product routes, not part of the current main baseline. /api/v1/* and /api/integrations/* are reserved from Render by PR #188 but are not Node-baseline routes and do not yet have a complete native Worker dispatcher in the clean integration branch.

### Exact dispatcher review

The PR #188 branch has one canonical routeConfig.js resolver and one switch(routeConfig.group) in worker.js. The five native route modules each use the shared bounded JSON reader; source scan found zero direct request.text() or request.json() calls. No duplicate handler registration was found for the five integrated families.

### Release workflow dependency

The Render service event on 22 November 2026 records deletion of production-readiness and service branch change to main. PR #188 now corrects .github/workflows/cloudflare-production-deploy.yml: manual-only, main-only, explicit boolean release confirmation, test/build before deploy, and no direct Render preflight. This change is only on the PR branch and has not been dispatched or deployed to production.
## Run 11 security delta — strict booleans and membership-aware sessions

PR #188 rejects non-boolean values for user active state and role canEdit/canManageTeam flags before mutation. String values such as "false" cannot become truthy permissions.

The shared durable session repository checks workspace_memberships on both session creation and every session lookup. It filters by the configured tenant UUID, session user UUID and status=active, then verifies the returned tenant_id and user_id exactly. Missing, invited, suspended or cross-tenant membership denies access and revokes the stale session. All five native route families call sessions.get before authenticated work: auth/session, documents, workspace, users/roles and settings.

The live build-phase inventory has zero membership rows and zero Auth users, so there is no signed-in production test user. Membership revocation, cross-tenant denial and session creation must still be exercised with synthetic users in disposable PostgreSQL/Worker staging.

The first-owner transaction now creates the owner user, active membership, optional Worker session digest and audit event atomically. Other generic user/role/settings/workspace mutations still require the corresponding atomic RPC integration and staging tests. Keep all five route flags default-off until those gates pass.

## Run 11 — membership-aware sessions and strict permissions

The Worker integration now uses a shared authorization helper. Owner, canEdit and canManageTeam are granted only for actual JSON boolean `true`; string values such as `"false"` cannot become truthy permissions. Module access requires an actual array containing the requested module.

The shared durable session repository checks `workspace_memberships` for an active row scoped by both the configured tenant UUID and session user UUID before creating a session, and rechecks that active membership on every session lookup. Missing, invited or suspended membership denies the request and revokes the stale session.

The current main schema already creates `workspace_memberships(tenant_id, user_id, role_key, status)`; owner bootstrap and user replacement synchronize these rows. No migration is added for this code-level check. Current live inventory has zero memberships and zero auth users, so no existing signed-in test user is available. PostgreSQL concurrency/atomic membership-disable plus session-create remains a staging gate; no production database write or migration was performed.



## Run 11 final — live Cloudflare and auth compatibility findings

The current integration branch contains one canonical resolver/dispatcher and six route families: health, auth/session, documents/private files, workspace, users/roles/audit and settings. All six route flags remain default-off. Platform Admin, backup, billing/Cashfree, AI, privacy, public API/webhooks, normalized registry reads and Admin import/export still require dependency-ordered integration and staging.

Node compatibility correction: main wrangler.jsonc uses compatibility date 2026-11-19. Cloudflare's current documentation says Node.js compatibility is enabled by default for dates on/after 2026-08-04; node:crypto is supported except listed exceptions, and scrypt is not listed as unsupported. No explicit nodejs_compat flag is required solely for this date. A real Worker login/hash invocation is still unverified and remains a release test.

The earlier full-application preview record in this document predates the current owner-session changes and is not current-head edge acceptance. No current-head Cloudflare deployment or real HTTP/Observability smoke is claimed in this run. The available Cloudflare connection was not used because it is not the RecruitOS account.

The last recorded production Worker snapshot showed RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false and no RECRUITOS_WORKER_* flags. This is historical, not a fresh dashboard read in this run. No production bindings were changed. The source wrangler.jsonc declares no Worker route flags or fallback binding.

### Tenant-row identity check refinement

The active-membership query now selects `tenant_id,user_id,status` and verifies both returned UUIDs exactly, in addition to PostgREST filters for tenant, user and `status=active`. A regression explicitly returns an active membership for a different tenant and verifies that session creation is rejected before any session insert. This is still application-level checking; atomic membership-disable/session-create concurrency must be proven in disposable PostgreSQL staging.



### Focused test evidence

Exact Git blob hashes were verified for `worker-api/authorization.js`, `authorization.test.js`, `sessionStore.js` and `sessionStore.test.js`. The isolated Node 22.16 run passed 13/13 tests across the strict-boolean helper and membership-aware session repository, including cross-tenant membership-row rejection. Route-handler suites, full repository tests, Vite build, oxlint and live edge E2E remain unverified.



## Owner bootstrap audit/session transaction — 2026-11-28

The Worker setup path prepares a raw bearer token and SHA-256 digest locally without a database write. It resolves the owner role catalog before commit, then passes only token_hash and expires_at to the four-argument recruitos_bootstrap_workspace_owner_with_audit RPC. The SQL transaction writes owner user store, active workspace membership, durable recruitos_sessions row and audit-events store together. The tenant-store adapter requires session_created=true, and the auth route independently checks sessionCreated before returning the HttpOnly cookie.

Node cloud persistence passes p_session: null and retains its existing Node session-store contract. The migration source is present but unapplied. It uses SECURITY DEFINER, pinned search_path pg_catalog, pg_temp, explicit public schema qualification, and service_role-only execution.

The earlier 3/3 migration-contract result predates this four-argument session extension and does not validate the current migration. New route, session, adapter and migration tests remain unexecuted in a complete checkout. Current focused checks are 27/27 syntax-only V8 parses, 7/7 in-memory route/fallback harness checks and 11/11 static SQL contract assertions. These do not replace full Node tests, PostgreSQL compilation/replay/rollback/concurrency, Vite build or oxlint.

As of the 2026-11-29 method-level scan, Node `server/index.js` has 43 method/path combinations across 32 path templates. PR #188 has 24 native route-registry registrations (55.8%); `GET /api/health` is native behind a default-off flag and reproduces Node Origin/x-tenant-id checks without adding workspace-suspension enforcement. The remaining 19 combinations not native in Worker are Platform Admin 9, backup 2, billing 6 and AI 2. Privacy, public API/webhooks and Admin import/export are additional Worker workstreams not represented by those Node parity rows. Keep the release gates for authenticated two-tenant CRUD, private-file Storage compensation, frontend E2E and current-head Cloudflare edge smoke. No backup exporter polish is being done absent discovered data.

## Exact Node path inventory extracted from server/index.js — 2026-11-28

A fresh method-level source scan of main `server/index.js` found 43 method/path combinations across 32 path templates. PR #188's route registry has 24 native registrations; `GET /api/health` is registered behind a default-off flag and mirrors Node Origin/x-tenant-id checks. The 19 missing combinations are Platform Admin (9), backup (2), billing (6) and AI (2). Nested document, user and role item paths are separately method-gated by the Worker registry.

| Exact Node path | Node method(s) | Worker-native status |
|---|---|---|
| /api/health | GET | Native when `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED=true` and tenant/allowed-origin bindings are ready; otherwise Node/Render fallback. `/api/edge-health` is Worker-only liveness |
| /api/audit | GET | Native team family, default-off |
| /api/auth/setup-status | GET | Native auth family, default-off |
| /api/auth/setup | POST | Native auth family, default-off |
| /api/auth/login | POST | Native auth family, default-off |
| /api/auth/session | GET | Native auth family, default-off |
| /api/auth/logout | POST | Native auth family, default-off |
| /api/documents | GET, PUT, POST | Native documents family, default-off |
| /api/roles | GET, POST | Native team family, default-off |
| /api/users | GET, POST | Native team family, default-off |
| /api/workspace | GET, PUT | Native workspace family, default-off |
| /api/settings | GET, PUT | Native settings family, default-off |
| /api/ai/models | GET | Missing on Worker |
| /api/ai/generate | POST | Missing on Worker; Node uses local Ollama and needs a Worker provider contract |
| /api/backup | GET | Missing on Worker; backup work remains deferred absent discovered customer data |
| /api/backup/restore | POST | Missing on Worker; not a release prerequisite absent actual data/asset need |
| /api/billing/ai-ledger | GET, POST | Missing on Worker; AI/Billing chain not integrated |
| /api/billing/cashfree/webhook | POST | Missing on Worker; raw-byte signature/idempotency chain not integrated |
| /api/billing/entitlements | GET | Missing on Worker |
| /api/billing/subscription | GET, POST | Missing on Worker |
| /api/platform-admin/status | GET | Missing on Worker |
| /api/platform-admin/workspaces | GET | Missing on Worker |

Additional Node dynamic prefix handlers cover Platform Admin workspace controls/plan/trial/credits/audit/details and nested document retention/item operations. Worker documents already cover collection GET/PUT/POST, item DELETE and retention PATCH. The five Worker route flags remain default-off.

This is source-level route parity, not proof that every Node response body or side effect is identical. Remaining release gates include authenticated two-tenant CRUD, platform-admin authorization, billing/Cashfree, private-file Storage compensation, migration replay/rollback, imports/exports if in release scope, frontend E2E and real Cloudflare edge smoke.


## Latest atomic team integration — 2026-11-28

The clean main-based PR #188 now selectively ports the compatible #177/#179 team-mutation contract without importing their stacked histories. `teamReadRoutes.js` uses `replaceUsersWithAudit` and `replaceRolesWithAudit`; it no longer calls `persistAudit` or `writeStore('roles')` for user/role mutations. The proposed `20261128120000` migration locks the actor's active membership `FOR SHARE`, appends audit in the same transaction, reconciles memberships through the existing user RPC and deletes sessions for users without active membership. A native 405 is returned for non-GET audit requests. Route and adapter tests are authored; no Node test suite or PostgreSQL migration replay has been executed. Team routes remain default-off.


## Run 11 follow-up — atomic settings/workspace and current-head preview (2026-11-28)

The main-based integration PR #188 now selectively ports the compatible atomic Settings and Workspace contracts from #183 and #186 without merging their stacked histories or replacing the existing route handlers.

- `settingsRoutes.js` no longer writes settings and audit separately. It requires `replaceSettingsWithAudit`, returns 409 on optimistic conflict, skips no-op writes, and fails closed when the users store or atomic adapter is unavailable. The matching source-only migration is `20261128130000_recruitos_atomic_settings_store_audit.sql`.
- `workspaceRoutes.js` no longer calls `persistAudit` or `writeStore('workspace')`. It uses `replaceWorkspaceWithAudit` for compare-and-swap plus audit in one RPC, returns 409 on conflict, 503 on missing/failing persistence, and records top-level workspace metadata changes as owner-only Workspace audit events. Missing users now fail closed instead of returning null to the legacy proxy. The matching source-only migration is `20261128140000_recruitos_atomic_workspace_store_audit.sql`.
- Team user/role mutations use `replaceUsersWithAudit` and `replaceRolesWithAudit`; owner bootstrap uses `bootstrapOwner` with user, membership, durable session and audit in one transaction.
- `tenantStore.js` now exposes five atomic adapters: owner bootstrap, user replacement, role replacement, settings replacement and workspace replacement.
- Migration source order in this branch is team `20261128120000`, settings `20261128130000`, workspace `20261128140000`, owner/session bootstrap `20261128150000`. All four are source-only and unapplied; disposable PostgreSQL compilation, replay, rollback and concurrency tests are mandatory before merge.
- Focused regression tests are authored: Settings route 10 + adapter/migration 13; Workspace route 12 + adapter/migration 11. They have not been executed in a complete checkout. Full repository tests, Vite build, oxlint and database tests remain pending.

### Current isolated RecruitOS Cloudflare preview

The exact PR #188 code snapshot `73f7445809453b95c8c00212c9f88618d02ad148` was uploaded as 18 modules to the isolated script `recruitos-cutover-pr188-20261128-run11`.

- Deployment record: `6f9507f2-514f-4c61-ad32-d2ffb2912a43`
- Version: `95b75c35-6cfb-452a-88ea-3d87aa2c190f`
- Created: 2026-11-28 14:40:45 UTC
- Allocation: 100%
- Startup: 8 ms
- Compatibility: `2026-11-19`, `nodejs_compat`
- Bindings are synthetic placeholders only; Supabase URL uses an invalid staging domain, global legacy fallback is disabled, all five native route flags remain absent/default-off, and there are no production secrets or data bindings.

The Workers.dev HTTP smoke returned platform HTTP 403 before Worker execution. Therefore deployment acceptance and module compilation are confirmed, but no successful edge request, authenticated route, CRUD, document, billing or frontend behavior is claimed. This preview is not production.

### Production and Render snapshot

The production Worker `recruitos` remains on its 25 November deployment/version; `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`, and no native route flags are enabled. No production binding or deployment was changed.

The Render service `srv-dbuut5jl550s73bocf9g` remains active, unsuspended, one-instance standby on `main`, auto-deploy off. The hard-coded `https://recruitos-api.onrender.com` remains as the rollback target, but `validApiOrigin` now accepts HTTPS only, preventing cookie-bearing upstream requests over plaintext HTTP. Current 28 November request logs and HTTP/CPU/memory metrics returned no samples, so actual upstream traffic remains unknown.

No production database write/migration, Preview-to-production copy, Render mutation or source-PR closure occurred.


## Run 11 follow-up — fail-closed native auth and document-storage release blocker (2026-11-28)

All five native route families now fail closed when the tenant user store is absent; they no longer return `null` to the generic legacy proxy for that condition.

- Auth setup-status reports `setupRequired: true` when the user store row is absent; first-owner setup may proceed to the atomic owner bootstrap RPC with an absent store; login/session return 503 until the store is available; logout revokes the durable session without requiring a users-store read.
- Team, Workspace, Settings and Documents return `WORKER_AUTH_STORE_UNAVAILABLE` / 503 when the user store is absent.
- Native route flags remain default-off. Global fallback remains enabled in production; the isolated preview has global fallback disabled.

### Documents are native but not yet transactionally consolidated

The current `documentRoutes.js` still performs `stores.writeStore('documents')` and a separate `persistAudit`, with external `files.write` / `files.remove` operations around the metadata change. This is an explicit P0 release blocker: an audit or ambiguous storage failure can leave metadata, audit and private-file state out of sync.

Do not enable the Documents route flag until generic document create/replace/delete/retention operations use one atomic metadata+audit transaction and explicit staged-file compensation/recovery. PR #62 adds strict retention-date validation and a consent-withdrawal batch review endpoint; PR #64 makes only that batch operation atomic, not generic document CRUD. PRs #127/#130/#133 are backup/restore compensation and private-file tenant-prefix/RLS evidence, not direct generic document-route fixes. Test upload, replace, delete, retention, audit rollback, ambiguous commit recovery, staged-file cleanup/retry and cross-tenant object isolation separately. Keep document and backup route flags off until their own gates pass.

### Current isolated RecruitOS Cloudflare preview

Runtime code snapshot: `7bb941cddb8af3f3bf966e164c4604e0388c57ff`.

- Script: `recruitos-cutover-pr188-20261128-run11`
- Deployment: `f62733b3-cf88-4ed1-8564-28141b098da7`
- Version: `1ea98a58-dc6f-4fa1-84eb-76a08961ab34`
- Created: 2026-11-28 14:46:56 UTC; 18 modules; 8 ms startup; 100% allocation.
- Synthetic-only bindings, invalid staging Supabase URL, fallback disabled, no production secrets/data, all native route flags default-off.

Workers.dev HTTP smoke still returns platform 403 before Worker execution. Deployment acceptance/module compilation is confirmed; route execution is not.

Production `recruitos` remains on its existing deployment with `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false` and native route flags off. Render `srv-dbuut5jl550s73bocf9g` remains active standby. No production deployment, binding change, DB write/migration or Preview-to-production copy occurred.


## Run 11 dispatcher contract and document dependency correction — 2026-11-28 20:23 IST

- The Worker dispatcher now treats a registered route handler that fails to return a `Response` as an implementation gap and returns HTTP 501 `WORKER_ROUTE_HANDLER_UNAVAILABLE` with `Cache-Control: no-store`; it no longer silently invokes a second Node/Render handler for the same route. This preserves the explicit global fallback only for routes that are not enabled/owned by the Worker.
- `worker.test.js` adds a regression for an unregistered `/api/workspace/*` subpath: HTTP 404 and zero upstream calls when the Workspace family is enabled.
- A focused V8 harness executed the exact committed `worker.js`, `routeConfig.js` and `legacyFallback.js` source with injected route-handler stubs: unregistered subpath returned 404; a registered route whose handler returned null returned 501 `WORKER_ROUTE_HANDLER_UNAVAILABLE`; both made zero upstream calls. This is not a full Node test suite or Cloudflare edge HTTP test.
- The previously recorded isolated preview runtime snapshot `7bb941cddb8af3f3bf966e164c4604e0388c57ff` predates this `worker.js` change. The current code head has not been redeployed to Cloudflare; the old deployment is now stale for this latest dispatcher fix.

### Document dependency scope correction

The current generic `documentRoutes.js` still performs separate document-store and audit-store writes plus private-file side effects. PR #62 adds strict retention-date validation and a consent-withdrawal batch endpoint; PR #64 adds an atomic RPC for that specific batch only. It does not make generic upload/replace/delete/retention operations atomic. PRs #127/#130/#133 are primarily backup/restore staging compensation and private-file tenant-prefix/RLS evidence, not direct generic document-route fixes. Keep the Documents route flag off until generic CRUD metadata+audit atomicity and file staging/compensation/recovery are implemented and tested. Keep backup/restore as a separate release gate.


## Current integration snapshot — 2026-11-28 20:57 IST

- Cloudflare preview deployment currently recorded for PR #188: runtime-code commit a8aa01565874819f1a9cd1c7d5fda8d07c5cfde8. A later code commit e2a765b07a6199e612c4a5745c6edfeebf2753eb changes route/method validation to precede required-binding checks; it has not been redeployed to the preview. Documentation-only commits also followed; use live PR metadata for final head/ahead/file totals. Exact base/merge-base remains b714c7a6840ca05a1760b106e3437d2c2667beba.
- Worker dispatch: one routeConfig.js resolver, one switch(routeConfig.group) in worker.js, five default-off native route families, no duplicate handler registrations. A registered handler that returns no Response now fails closed with 501; malformed/unregistered subpaths under an enabled family return 404 rather than proxying.
- Route parity remains source-level 12/22 Node API path families. Platform Admin, billing/Cashfree, AI, privacy, Public API/webhooks and Admin import/export are not yet integrated into this branch. Generic document metadata/audit plus private-file side effects remain non-atomic; keep Documents default-off.
- Cloudflare's PR bot confirms Build Success and Deployment Success for the current PR head a8aa015: deployment 6e605bf4-d232-4966-bcd3-4c2be13d2279, preview URL https://codex-worker-cutover-integration-main-20261128-r11-recruitos.recruitos-app.workers.dev. Direct HTTP requests to /api/health and /api/edge-health were inaccessible to the available clients, so no route execution/auth/CRUD E2E is claimed. Confirm preview binding isolation before any sensitive E2E.
- GitHub enumerated 192 open PRs; 190 match the broad Worker/cutover scope; exact base-SHA-to-parent-head matching found 169 dependency edges and 23 roots. All 61 Worker-named branches were compared against exact main: 50 have the exact main merge-base and zero behind; 11 are diverged. The branch codex/worker-billing-lifecycle-integrated-20261128 now resolves at 413 ahead / 0 behind; an earlier compare 404 was transient.
- PR #188's production workflow is now manual-only and main-only, requires confirm_cloudflare_only=true, runs npm ci, npm test, npm run lint and npm run build before deployment, and verifies both health endpoints. It removes the deleted production-readiness ref and direct Render health/setup-status preflights. The workflow has not been run.
- Current head has no combined status entries or workflow runs. Associated earlier PR runs Quality checks #1112 and RecruitOS CI #513 failed; job-log retrieval returned 404 BlobNotFound, so the failure cause is unknown. No manual dispatch or retry was made. Full npm test, Vite build, oxlint and PostgreSQL migration replay/rollback/concurrency remain pending. Two new worker.test.js regressions cover 404 for malformed subpaths and 405 for unsupported methods before binding-readiness errors; they are authored but unexecuted.
- Render recruitos-api (srv-dbuut5jl550s73bocf9g) remains active, unsuspended, one instance, main, auto-deploy off; latest live deployment dep-dc09s6l6e07s73c4e5pg from f39904e4f33bd94b488033fe808fb56ef0f3e59a. The six 18-Nov failures were post-build nonZeroExit: 1, evicted=false; later retry succeeded. 28-Nov 00:00–15:30 UTC logs/HTTP/CPU/memory/instance metrics returned no samples; upstream volume is unknown.
- The hard-coded HTTPS Render origin and one guarded generic upstream fetch remain. The last production fallback snapshot was historical (disable=false, so fallback permitted), not re-read in this checkpoint. No production Worker binding/deployment, production DB write/migration, Preview-to-production copy, Render mutation, source PR closure or Recruzant AI work occurred.


## Run 11 route-parameter hardening — 2026-11-28 22:02 IST

A route-registry edge case was found for encoded separators inside single-segment document, user and role IDs. For example, a path such as `/api/documents/a%2fb` could pass the one-segment method check even though a downstream decode changes the ID into multiple path segments. Double-encoded variants had the same ambiguity.

- `worker-api/routeConfig.js` now rejects slash/backslash separators encoded at any nested `%25` depth using the raw pathname check `/%(?:25)*(?:2f|5c)/i`.
- The route remains captured by its native family but is marked unsupported, so the Worker returns 404 before binding access or any legacy upstream request.
- `worker-api/routeConfig.test.js` adds single- and multi-encoded slash/backslash cases for Documents and Team resource IDs.
- Focused isolated Node harness: **13/13 route-shape cases passed**, including valid document item DELETE and retention PATCH controls. This is not the full repository test runner.
- Node/Worker source-level coverage remains **12/22 path families**. This fix does not increase route parity. Generic document metadata/audit and private-file side effects remain non-atomic; the Documents route flag stays default-off.


## Run 11 late integration dependency check — 2026-11-28 23:03 IST

Current PR #188 is still the main-based five-family Worker foundation. Its canonical `routeConfig.js` and `worker.js` do **not** yet register a `public-api` or `data-migration` route family. The Node/Worker source inventory remains 12/22 path families; public API, webhook delivery and Admin import/export must not be described as native parity yet.

Fresh branch comparison against the PR #188 head:

- Public API foundation #187: 610 commits ahead / 166 behind PR #188, common merge base is exact `main`; both `worker.js` and `worker-api/routeConfig.js` change. It cannot be merged wholesale without replacing the clean dispatcher.
- Admin Data Migration #194: 684 commits ahead / 166 behind PR #188, same common merge base; it changes `worker.js` and `routeConfig.js`, and adds both `publicApiRoutes.js` and `dataMigrationRoutes.js`. Selective integration is required.
- The #194 Data Migration implementation is the preferred candidate over competing #190, but keep it out of PR #188 until the exact owner-session route, tenant derivation, independent default-off `RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED` flag, archive signing/encryption bindings, no-Render reservation and authenticated two-tenant E2E are proven.
- The Data Migration validation chain now extends through #214 (reject malformed/lossy CSV rows) and #216 (symmetric CSV/XLSX tabular bounds). These are source PRs, not proof of a working Worker endpoint.
- Public API child #215 adds a bounded Requirements detail read on the #213 Client detail stack. It does not modify the PR #188 entrypoint or register a route there.
- Keep one `/api/integrations/*` family if/when internal Data Migration is ported. Do not create a second `/api/data-migration/*` dispatcher, and do not send owner-session Data Migration requests through public API-key authentication.
- Generic document CRUD remains separately release-gated because metadata/audit persistence and private-file side effects are not yet one recoverable transaction.

The complete 196-open-PR graph has 173 exact parent-head to child-base SHA edges and 23 roots; the narrower 132-PR keyword subset has 96 edges and 36 roots. All 61 Worker branch comparisons are recorded in `docs/Worker-Open-PR-Ancestry-2026-11-28.md`.


## Run 20 — native health route parity

The canonical route registry now includes `GET /api/health` as a sixth route family, behind the default-off `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED` flag. It requires only the configured environment tenant ID and allowed-origin list (production: `RECRUITOS_TENANT_ID` + `RECRUITOS_ALLOWED_ORIGINS`; Preview: `RECRUITOS_PREVIEW_TENANT_ID` + `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`), not Supabase credentials.

The handler reproduces Node's order and contract: Origin allowlist check first, then trimmed `x-tenant-id` equality against the configured process tenant, then `{ status: 'ok' }`. Node explicitly skips workspace-suspension controls for this path; the Worker does not add them. POST/other methods return 404, matching Node's unmatched route behavior. When the flag is off or bindings are incomplete, the normal Node/Render fallback remains authoritative.

Method parity is now 24/43 (55.8%) native registrations, with 19 missing combinations: Platform Admin 9, backup 2, billing/Cashfree 6, AI 2. All six route flags remain default-off; production has not enabled the health flag.
