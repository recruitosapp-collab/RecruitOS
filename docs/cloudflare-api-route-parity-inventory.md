# RecruitOS Node / Cloudflare Worker API route-parity inventory

**Snapshot:** `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba` (2026-11-28 review).
**Sources:** `server/index.js` (Node compatibility API) and `worker.js` (Cloudflare entrypoint).

This inventory describes the checked-in `main` baseline and the small main-based integration increment in PR #188. It does not treat unmerged sibling PR code as deployed or enabled.

## Current Worker dispatch on main

The main Worker has five explicit feature-flagged native route families:

| Worker route family | Paths / methods dispatched | Required flag |
|---|---|---|
| Auth/session | `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/setup-status`, `GET /api/auth/session`, `POST /api/auth/logout` | `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED` |
| Documents/private files | `/api/documents` and `/api/documents/*` | `RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED` |
| Workspace | `/api/workspace` | `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED` |
| Team/users/roles/audit | `/api/roles*`, `/api/users*`, `GET /api/audit` | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED` |
| Settings | `/api/settings` | `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED` |

The Worker also has a direct `GET /api/edge-health` endpoint. PR #188 aliases `GET /api/health` to the same local response, preserving the health-check contract without calling an upstream.

The main branch does not contain `worker-api/routeConfig.js`; route selection is currently explicit in `worker.js`. Each native family is default-off unless its binding is exactly `true`.

## Node API route matrix

| Node route family | Node methods and paths | Worker-native on main / PR #188 | Current gap |
|---|---|---|---|
| Health | `GET /api/health` | Yes, direct Worker response | Health parity added by PR #188 |
| Auth/session | `GET /api/auth/setup-status`, `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` | Yes, behind auth flag | Full authenticated staging still required |
| Audit | `GET /api/audit` | Yes, behind team flag | Unsupported methods are not explicitly dispatched by the main condition |
| Roles | `GET/POST /api/roles`, `PATCH/DELETE /api/roles/:id` | Yes, behind team flag | Full role CRUD and session-revocation E2E pending |
| Users | `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` | Yes, behind team flag | Full user CRUD and membership E2E pending |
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
- The guard does not block Worker-native routes such as `/api/health`.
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
| `/api/roles`, `/api/roles/:id` | GET/POST/PATCH/DELETE | Team handler behind team flag | Implemented in source chain; atomic/audit and full staging still gated |
| `/api/users`, `/api/users/:id` | GET/POST/PATCH/DELETE | Team handler behind team flag | Implemented in source chain; full membership/session E2E pending |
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

Node `GET /api/health` currently returns `{ status: 'ok' }`. The Worker health alias returns the same `status: 'ok'` plus additive `service` and `runtime` fields, with `Cache-Control: no-store`; non-GET methods return 405 with `Allow: GET`. This is backward-compatible for status consumers but not byte-for-byte payload parity. Keep the additive metadata documented rather than claiming identical response bodies.


## Clean main-based route registry consolidation — 2026-11-28

PR #188 remains the single main-based cutover integration branch. It now adds worker-api/routeConfig.js and changes worker.js to use one canonical route-family resolver plus one switch(routeConfig.group) dispatcher. The earlier inline path/method predicates have been removed from the Worker entrypoint. The public-path reservation and global fallback guard remain in worker-api/legacyFallback.js.

### Current native families on the clean main branch

All five route flags remain default-off. resolveEnabledRouteConfig() returns null when a flag is off, preserving the explicit legacy rollback path. When a family is enabled:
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
| Health | /api/health GET and /api/edge-health GET are direct Worker responses, outside the tenant route registry | None |

worker-api/legacyFallback.js owns shared bounded path normalization and the permanent /api/v1 + /api/integrations reservation. It is shared by the route registry, so the Worker does not maintain a second path-normalization implementation.

### Deliberate compatibility behavior

- Route flags remain default-off in production.
- If an enabled handler returns null because its tenant store has not yet been migrated, the legacy Node/Render path remains available until the global fallback guard is enabled after staging.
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

PR #188 is the single clean main-based cutover branch (36 commits ahead, 0 behind at this checkpoint). It adds one canonical `worker-api/routeConfig.js` and one `switch(routeConfig.group)` dispatcher in `worker.js`. The five native families on this branch are auth/session, documents/private files, workspace, users/roles/audit and settings. Health is a direct Worker response. Route flags remain default-off.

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
- `.github/workflows/cloudflare-production-deploy.yml`: direct Render health and auth setup-status preflight calls before Worker deployment; trigger/job guard both require `production-readiness`. GitHub ref lookup for that branch returned 404 at the time of this inventory.
- `worker.test.js`: explicit fallback regression assertion.
- README, recovery documentation, online launch checklist and production launch plan still describe Render as the current API runtime.

The fallback and workflow references are intentionally retained until the full isolated staging gates pass.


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

The Render service event on 22 November 2026 records deletion of production-readiness and service branch change to main. The current .github/workflows/cloudflare-production-deploy.yml still requires production-readiness for both push trigger and job condition. This must be reconciled in a controlled release workflow change; do not make a production deployment or fallback change as part of this documentation update.
## Run 11 security delta — team booleans and membership enforcement

PR #188 now rejects non-boolean values for user active state and role canEdit/canManageTeam flags before any mutation. This closes the string-'false' coercion path. Two regression tests cover five invalid user-active values and four invalid role-permission values. V8 syntax parsing passed for the updated route and test file; the Node tests were not executed in a complete checkout.

The main Worker session store is tenant-scoped by the configured Worker tenant ID, and store/RPC calls include that tenant ID. However, a fresh count-only Supabase check shows workspace_memberships has zero rows, and its table comment states it is not yet wired into application routes. Current native route authentication checks a tenant-scoped durable session plus an active user in the tenant users store, but does not read workspace_memberships. Therefore membership revocation is not enforced on GET/read requests. Owner bootstrap must create the membership row and a shared membership-aware auth check must be integrated before multi-tenant cutover.

Separate user/role/settings/workspace data and audit writes also remain in the minimal PR #188 route handlers. The atomic RPC work in #177/#179/#183/#186 has not been ported or staging-verified. Keep all five route flags default-off until the corresponding atomic migrations and two-tenant PostgreSQL/Worker tests pass.

## Run 11 — membership-aware sessions and strict permissions

The Worker integration now uses a shared authorization helper. Owner, canEdit and canManageTeam are granted only for actual JSON boolean `true`; string values such as `"false"` cannot become truthy permissions. Module access requires an actual array containing the requested module.

The shared durable session repository checks `workspace_memberships` for an active row scoped by both the configured tenant UUID and session user UUID before creating a session, and rechecks that active membership on every session lookup. Missing, invited or suspended membership denies the request and revokes the stale session.

The current main schema already creates `workspace_memberships(tenant_id, user_id, role_key, status)`; owner bootstrap and user replacement synchronize these rows. No migration is added for this code-level check. Current live inventory has zero memberships and zero auth users, so no existing signed-in test user is available. PostgreSQL concurrency/atomic membership-disable plus session-create remains a staging gate; no production database write or migration was performed.



## Run 11 final — live Cloudflare and auth compatibility findings

The current integration branch contains one canonical resolver/dispatcher for health plus the five existing native families: auth/session, documents/private files, workspace, users/roles/audit and settings. All five route flags remain default-off. Platform Admin, backup, billing/Cashfree, AI, privacy, public API/webhooks, normalized registry reads and import/export still require dependency-ordered integration and staging.

Worker authorization now uses strict JSON booleans for owner, canEdit and canManageTeam. Durable session creation and every session lookup recheck `workspace_memberships` by both tenant UUID and user UUID; missing/inactive membership denies access and revokes stale sessions. This is code-only; no migration was applied. The live table has zero rows, and no test user exists in Auth.

**Node compatibility is an additional release blocker.** `worker-api/passwordAuth.js` statically imports `node:crypto` and `node:util` and calls `scrypt`/Buffer APIs. Production Worker settings currently report `compatibility_flags=[]`; main `wrangler.jsonc` has no `nodejs_compat` flag. The isolated preview was deployed with `nodejs_compat` solely to resolve the module graph, but no real edge login/scrypt invocation was observed. Prove legacy scrypt hash compatibility in an isolated Worker or replace the adapter with a tested Worker-compatible implementation before enabling auth routes or changing production flags.

The full application preview is deployed as `recruitos-cutover-staging-20261128-r11` (deployment `057fcbf8-c518-4a5d-bcc3-133e330c4dc5`, version `dfc348db-9350-4635-8c9e-326992dcbb61`). It has workers.dev enabled, preview URLs disabled, synthetic-only Supabase bindings pointing at `example.invalid`, all five route flags enabled for dispatch testing, and fallback disabled in the preview. Observability is enabled. Direct HTTP requests to workers.dev were inaccessible from the execution client; the temporary scheduled smoke worker produced no telemetry and was removed. Deployment acceptance is not edge smoke acceptance.

Live production Worker `recruitos` was read-only checked: `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`, no `RECRUITOS_WORKER_*` flags, `compatibility_flags=[]`, no production observability configuration. Production deployment/bindings were not changed.



### Tenant-row identity check refinement

The active-membership query now selects `tenant_id,user_id,status` and verifies both returned UUIDs exactly, in addition to PostgREST filters for tenant, user and `status=active`. A regression explicitly returns an active membership for a different tenant and verifies that session creation is rejected before any session insert. This is still application-level checking; atomic membership-disable/session-create concurrency must be proven in disposable PostgreSQL staging.



### Focused test evidence

Exact Git blob hashes were verified for `worker-api/authorization.js`, `authorization.test.js`, `sessionStore.js` and `sessionStore.test.js`. The isolated Node 22.16 run passed 13/13 tests across the strict-boolean helper and membership-aware session repository, including cross-tenant membership-row rejection. Route-handler suites, full repository tests, Vite build, oxlint and live edge E2E remain unverified.



## Owner bootstrap audit transaction and runtime compatibility correction — 2026-11-28

The first-owner Worker path previously committed users plus membership through the owner bootstrap RPC, then wrote the bootstrap audit event separately. Audit-store failure could leave an owner created without a successful setup response/session. The integration branch now calls the new recruitos_bootstrap_workspace_owner_with_audit RPC from both Worker and Node cloud-persistence handlers; users, membership and audit history are one PostgreSQL transaction. Migration source: supabase/migrations/20261128150000_recruitos_atomic_owner_setup_audit.sql. It is not applied; disposable PostgreSQL compilation, rollback and concurrency tests remain required.

The Worker still checks active membership on durable-session creation and every lookup. This is application-level membership revalidation; a concurrent membership-revocation/session-operation race still requires PostgreSQL staging tests.

Node crypto note corrected: main wrangler.jsonc uses compatibility date 2026-11-19. Cloudflare's current documentation says Node.js compatibility is enabled by default for dates on/after 2026-08-04; node:crypto is fully supported except listed exceptions, and scrypt is not listed as unsupported. No explicit flag is required solely for this date. A real Worker login/hash invocation is still unverified and remains a release test. See https://developers.cloudflare.com/workers/runtime-apis/nodejs/ and https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/.

The latest recorded preview predates this owner-bootstrap code update; it is not current-head edge acceptance. No current-head Cloudflare HTTP/Observability smoke is claimed.


## Owner bootstrap atomicity verification update — 2026-11-28

The Worker and Node cloud-persistence first-owner setup now call recruitos_bootstrap_workspace_owner_with_audit. It atomically writes owner user, active workspace membership and owner audit history; separate audit-store read/write was removed from the cloud path. The old RPC remains for compatibility. Migration source is present but unapplied.

The migration contract test passed 3/3 in an isolated Node 22.16 harness. V8 syntax parsing passed for changed Worker/Node modules. PostgreSQL compile/replay, transaction rollback, concurrent first-owner attempts and full route tests remain pending. Two automatic PR checks failed with job-log BlobNotFound; no rerun/dispatch was performed.


## Exact Node path inventory extracted from server/index.js — 2026-11-28

A fresh source scan of main server/index.js found 22 exact url.pathname equality routes plus dynamic prefix dispatches. Exact path coverage on the clean Worker branch is 12/22; nested document, user and role item paths are separately method-gated by the Worker registry.

| Exact Node path | Node method(s) | Worker-native status |
|---|---|---|
| /api/health | GET | Native local Worker response |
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
