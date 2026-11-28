# RecruitOS Cloudflare API route parity inventory

Verified against server/index.js and the Worker entry point on 2026-11-27. Current comparison anchors: main b714c7a6840ca05a1760b106e3437d2c2667beba; consolidation PR #115 d3fff523ef4f3a681fb0dfec975b230d3a94681f; backup child PR #119 4bc07569beb61ffac8ae2c5d8fa461dcab75243c. Scope: recruitosapp-collab/RecruitOS only.

## Runtime decision

Cloudflare Workers + Supabase is the target runtime. The Render proxy remains only as a temporary rollback path while route parity is incomplete. Do not add new backend features to Render, enable a Worker route flag without its staging contract, or remove the fallback until all route families and rollback gates pass.

The inventory below describes source-level parity, not proof that production flags are enabled or that live Supabase/Cloudflare E2E has passed.

## Route inventory

| Node API route in server/index.js | Worker-native handler on this branch | State / owner |
|---|---|---|
| GET /api/health | PR #141 adds a Worker-native alias to the no-upstream edge-health response with GET-only/no-upstream tests | Implemented in source branch only; live deployed Worker script inspected on 2026-11-27 still lacks this alias, so production parity remains unverified |
| GET /api/auth/setup-status, POST /api/auth/setup, POST /api/auth/login, GET /api/auth/session, POST /api/auth/logout | worker-api/authSessionRoutes.js | Implemented behind RECRUITOS_WORKER_AUTH_ROUTES_ENABLED; staging and membership/session lifecycle verification pending |
| GET /api/audit | worker-api/teamReadRoutes.js | Implemented behind team flag |
| GET /api/platform-admin/status, GET /api/platform-admin/workspaces | worker-api/platformAdminRoutes.js | Implemented behind RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED; membership is checked in the immutable request tenant, active platform-admin identity is required before global registry reads, and registry reads are metadata-only. PlatformAdmin.jsx remains read-only until the controls migration is compiled and verified in disposable staging |
| GET /api/platform-admin/workspaces/:tenantId/details | worker-api/platformAdminRoutes.js; metadata-only agency, store-key and membership summary, no workspace payload or AI ledger read | Implemented behind platform-admin flag; active platform-admin authorization and audit required |
| GET /api/platform-admin/workspaces/:tenantId/controls, GET .../audit | worker-api/platformAdminRoutes.js | Implemented read-only; active platform-admin authorization required before target-tenant reads |
| PATCH /api/platform-admin/workspaces/:tenantId/controls | `worker-api/platformAdminRoutes.js` calls `recruitos_update_platform_workspace_controls` | Worker-native atomic controls + settings projection + append-only audit RPC; requires `Idempotency-Key`, rechecks active platform admin in the transaction, and rejects key reuse with a different request hash. Migration is source-only/unapplied; disposable staging verification pending; UI remains read-only. |
| PATCH /api/platform-admin/workspaces/:tenantId/plan, PATCH .../trial, POST .../credits | No handler in this child | AI Billing task owns plan/trial/credit behavior; do not duplicate or port here |
| GET /api/roles, POST /api/roles, PATCH /api/roles/:id and role mutations | worker-api/teamReadRoutes.js | Implemented behind team flag; verify full role mutation parity in staging |
| GET /api/users, POST /api/users, PATCH /api/users/:id, DELETE /api/users/:id | worker-api/teamReadRoutes.js | Implemented behind team flag; membership/session revocation runtime tests pending |
| GET /api/backup, POST /api/backup/restore | worker-api/backupRoutes.js + worker-api/backupIntegrity.js | Signed tenant-bound Worker implementation exists; keep RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED off until isolated signed-in two-tenant restore/rollback passes |
| POST /api/billing/cashfree/webhook | No dispatch handler on this branch; enabled route groups return 501 before legacy proxy fallback | AI Billing task owns payment/webhook parity; existing route-config declaration is not proof of implementation |
| GET /api/billing/entitlements, GET /api/billing/ai-ledger | worker-api/aiBillingRoutes.js | Durable plan-version snapshot and tenant-scoped ledger RPC behind AI Billing flag; subscription GET remains 501 |
| POST /api/billing/subscription | Explicit Worker gate returns 501 SUBSCRIPTION_MUTATIONS_NOT_READY before the isolate-local billingReadRoutes queue can run | All Worker subscription writes remain disabled until AI Billing supplies a durable tenant-scoped contract; no billing mutation logic was changed here |
| POST /api/billing/ai-ledger | No Worker write handler; the billing-read route gate now matches all methods and returns 501 for this unsupported write when enabled | AI Billing task owns ledger mutations; no write logic was changed here |
| GET /api/settings, PUT /api/settings | worker-api/settingsRoutes.js | Implemented behind settings flag |
| POST /api/ai/extract-resume, GET /api/ai/models, POST /api/ai/generate | No Worker handler in this branch | AI provider/runtime ownership; do not add Gemini or credit logic in this platform child |
| GET /api/workspace, PUT /api/workspace | worker-api/workspaceRoutes.js | Implemented behind workspace flag; full data parity and concurrency staging remain |
| GET /api/documents, PUT /api/documents, POST /api/documents, retention and document-id subroutes | worker-api/documentRoutes.js + worker-api/privateFileStorage.js | Implemented behind document flag; private-file staging/key recovery E2E remains |
| GET /api/ai/usage (Worker route-config entry) | worker-api/aiBillingRoutes.js; durable entitlement snapshot + tenant-scoped ledger usage RPC, behind AI Usage or AI Billing flag | AI Billing; live secret/consent and disposable staging verification pending |

## Worker-only readiness endpoints

- GET /api/edge-health: confirms only the Cloudflare Worker runtime; no upstream request.
- GET /api/platform-readiness (added in this child): read-only checks the configured tenant exists in agencies and that workspace_stores, workspace_memberships, recruitos_sessions, platform_admins and platform_admin_audit_events are queryable with the Worker service role. It rejects x-recruitos-tenant-id overrides and returns only boolean check names, never tenant IDs, rows or secrets.

## Safety and rollout rules

1. Keep each RECRUITOS_WORKER_*_ROUTES_ENABLED flag off until its own contract and isolated staging E2E pass.
2. Platform Admin's global workspace registry is permitted only after active platform-admin authorization. Its membership lookup remains filtered by the immutable request tenant; global metadata reads select no workspace payloads.
3. A divergent earlier Worker Platform Admin implementation in PR #21 was reviewed but not copied: its missing-user-store path returned null and could fall through to the legacy proxy. The current handler returns 503 and keeps enabled /api/platform-admin/* requests inside the Worker. Cross-tenant detail/control/audit reads require active platform-admin authorization. PlatformAdmin.jsx remains read-only until the controls migration is compiled and verified in disposable staging.
4. Team, settings, workspace, document and AI billing handlers return 503 when the request tenant's users store is missing; backup and platform-admin handlers retain their dedicated 503 codes. No auth-store failure returns null.
5. After native dispatch, any request matched by an enabled routeConfig but not handled by a Worker module returns 501 WORKER_ROUTE_NOT_IMPLEMENTED before the Render proxy. Cashfree and subscription lifecycle remain unwired; AI usage now dispatches through the durable AI billing handler.
6. Keep the backup flag off until signed-in disposable-tenant export/restore, HMAC tamper rejection, cross-tenant rejection, AI-ledger snapshot consistency, private-file rollback and compensation all pass.
7. Billing/Cashfree/AI-credit mutations remain with the AI Billing task; ATS/CRM and other core records remain with Core Modules.
8. The release workflow preflight checks Cloudflare Worker edge health, and post-deploy verification checks Worker health plus Supabase readiness. It no longer calls the Render API.
9. The hard-coded Render origin in worker.js is deliberately retained as a temporary rollback path. Do not remove it until every route above is Worker-native, staging E2E and restore/rollback pass, and zero Render traffic is evidenced.

## Verification limits

The tests added with this child are contract tests and stubs. They do not prove production Worker flags, live Supabase grants/RLS, Cashfree, private Storage, real backup restore, or zero Render traffic. No deployment or workflow run is authorized by this change.


## Exhaustive endpoint matrix extracted from `server/index.js` (2026-11-27)

This matrix records every literal API path and every dynamic path matcher found in the current 1,561-line Node API entry point. It is a source inventory, not a claim that every route has Worker parity. `server/workerApiParity.test.js` fails if a literal or dynamic Node route is added without updating this inventory.

| Node API endpoint | Node methods | Worker-native status on this branch | Owner / next gate |
|---|---|---|---|
| `/api/health` | GET | Implemented as a no-upstream alias of `/api/edge-health`; GET-only regression added from PR #137 | Platform; production smoke pending |
| `/api/auth/setup-status` | GET | `worker-api/authSessionRoutes.js`, feature-flagged | Platform; isolated setup/login/session E2E pending |
| `/api/auth/setup` | POST | `worker-api/authSessionRoutes.js`, feature-flagged | Platform; production tenant and durable owner-setup verification pending |
| `/api/auth/login` | POST | `worker-api/authSessionRoutes.js`, feature-flagged | Platform; session/membership E2E pending |
| `/api/auth/session` | GET | `worker-api/authSessionRoutes.js`, feature-flagged | Platform; multi-instance revocation test pending |
| `/api/auth/logout` | POST | `worker-api/authSessionRoutes.js`, feature-flagged | Platform; staging E2E pending |
| `/api/audit` | GET | `worker-api/teamReadRoutes.js`, team flag | Platform; retention and audit compatibility E2E pending |
| `/api/platform-admin/status` | GET | `worker-api/platformAdminRoutes.js`, read-only | Platform; staging authorization pending |
| `/api/platform-admin/workspaces` | GET | `worker-api/platformAdminRoutes.js`, metadata-only read | Platform; two-tenant admin authorization pending |
| `/api/platform-admin/workspaces/:tenantId/details` | GET | `worker-api/platformAdminRoutes.js`; metadata-only; no workspace payload or AI ledger | Platform; staging authorization pending |
| `/api/platform-admin/workspaces/:tenantId/controls` | GET, PATCH | GET is Worker-native and platform-admin-only; PATCH calls the atomic controls RPC with idempotency and in-transaction admin recheck. Migration is source-only; staging compile/concurrency/rollback tests pending | Platform; keep UI mutation disabled until staging passes |
| `/api/platform-admin/workspaces/:tenantId/plan` | PATCH | Not implemented; no Worker mutation | AI Billing; durable subscription contract required |
| `/api/platform-admin/workspaces/:tenantId/trial` | PATCH | Not implemented; no Worker mutation | AI Billing; durable subscription contract required |
| `/api/platform-admin/workspaces/:tenantId/credits` | POST | Not implemented; no Worker mutation | AI Billing; durable ledger RPC required |
| `/api/platform-admin/workspaces/:tenantId/audit` | GET | Worker-native target-tenant query; platform-admin authorization required | Platform; staging authorization pending |
| `/api/roles` | GET, POST | `worker-api/teamReadRoutes.js`, team flag | Platform; mutation concurrency E2E pending |
| `/api/roles/:id` | PATCH, DELETE | `worker-api/teamReadRoutes.js`, team flag | Platform; owner/last-owner invariants need staging tests |
| `/api/users` | GET, POST | `worker-api/teamReadRoutes.js`, team flag | Platform; seat and membership E2E pending |
| `/api/users/:id` | PATCH, DELETE | `worker-api/teamReadRoutes.js`, team flag | Platform; atomic membership/session revocation E2E pending |
| `/api/backup` | GET | Signed tenant-bound Worker backup route | Platform; production tenant and encrypted backup evidence pending |
| `/api/backup/restore` | POST | Signed Worker restore with staged private files and compensation | Platform; disposable signed-in restore drill pending |
| `/api/billing/cashfree/webhook` | POST | No Worker dispatch; fail-closed 501 when enabled | AI Billing; signature/idempotency contract required |
| `/api/billing/subscription` | GET, POST | Worker billing-read/cashfree gates return 501 until durable subscription lifecycle and sandbox order handlers are integrated | AI Billing; subscription RPC + Cashfree sandbox lifecycle required |
| `/api/billing/ai-ledger` | GET, POST | worker-api/aiBillingRoutes.js behind AI Billing flag; GET uses tenant-scoped ledger RPC, POST remains 501 | AI Billing; purchased/admin FIFO mutation contract required |
| `/api/billing/entitlements` | GET | worker-api/aiBillingRoutes.js, durable plan-version snapshot + ledger RPC, AI Billing flag | AI Billing; subscription lifecycle and staging verification pending |
| `/api/settings` | GET, PUT | `worker-api/settingsRoutes.js`, settings flag | Platform; production tenant binding pending |
| `/api/ai/extract-resume` | POST | No Worker handler; fail-closed 501 | AI Billing; Gemini/provider and privacy contract required |
| `/api/ai/models` | GET | No Worker handler; fail-closed 501 | AI Billing; provider configuration contract required |
| `/api/ai/generate` | POST | worker-api/aiGenerationRoutes.js + geminiProvider.js + versioned reservation/consent RPCs; feature-flagged | AI Billing; Gemini secret, explicit DPDP consent evidence and disposable staging E2E pending |
| `/api/workspace` | GET, PUT | `worker-api/workspaceRoutes.js`, workspace flag | Platform; full CRUD/concurrency E2E pending |
| `/api/documents` | GET, PUT, POST | `worker-api/documentRoutes.js` + tenant-prefixed private storage | Platform; real Storage upload/download/rollback pending |
| `/api/documents/retention/review-required` | POST | `worker-api/documentRoutes.js`, document flag | Platform; consent/retention batch E2E pending |
| `/api/documents/:id/retention` | PATCH | `worker-api/documentRoutes.js`, document flag | Platform; owner review/retention E2E pending |
| `/api/documents/:id` | DELETE | `worker-api/documentRoutes.js`, document flag | Platform; private-file deletion/compensation E2E pending |

Worker-only readiness routes (not present in `server/index.js`): `GET /api/edge-health` and `GET /api/platform-readiness`. The first proves only Worker execution; the second is a read-only configured-tenant/table connectivity check and is not a substitute for a verified production tenant ID, RLS policies, route authorization or staging E2E.

### Current parity gate

- Node API literal route paths and dynamic matchers are now checked by a Node regression test. New Node routes must update this table before the test passes.
- A Worker handler existing behind a feature flag is source parity only. Keep route flags disabled until the exact production tenant is reconciled, Cloudflare bindings are verified, and the corresponding isolated staging contract passes.
- AI/Billing routes remain owned by the AI Billing & Release task; ATS/CRM requirements, candidates, interviews and placements remain owned by Core Modules. This platform increment does not copy or alter those implementations.
- PR #137 remains an independent Draft source PR. Its exact `worker.js` health alias and `worker.test.js` no-upstream/GET-only tests are selectively ported here; no merge or branch rewrite is performed.


## Live Cloudflare Worker configuration snapshot — 2026-11-27

Read-only Cloudflare API inspection found one Worker script, `recruitos`, served under the `recruitos-app.workers.dev` subdomain. The deployed script was last modified 2026-11-25 and was last deployed from the Dashboard.

- The non-secret `RECRUITOS_TENANT_ID` binding matches the RecruitOS-labeled agency in the connected Supabase project. This is Cloudflare Worker evidence only; it does **not** prove the Render service's `RECRUITOS_TENANT_ID`.
- The Worker `SUPABASE_URL` binding matches the connected RecruitOS project and its private-document bucket binding matches `recruitos-private-documents`.
- None of the ten `RECRUITOS_WORKER_*_ROUTES_ENABLED` bindings is present in the live Worker settings. Route modules in source are not enabled in the current live configuration.
- `RECRUITOS_BACKUP_SIGNING_KEY`, `GEMINI_API_KEY` and `RECRUITOS_PREVIEW_TENANT_ID` bindings are absent. Backup/restore and Gemini generation cannot be enabled safely from the current configuration.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK` is present but false; the deployed script does not reference it. The live script still contains the hard-coded Render origin. Only `/api/edge-health` is Worker-native in the deployed script; `/api/health` still needs a later gated deployment.
- Cloudflare inventory: no D1 databases, KV namespaces, Durable Object namespaces, Queues or custom Worker domains. R2 is not enabled on the account (the read-only list request returned Cloudflare error 10042). Supabase Storage remains the observed private-file bucket.

These are configuration/source observations, not a production route smoke test. Do not enable route flags, change traffic or remove the fallback until Render tenant/filesystem inventory, encrypted backup/restore, isolated staging E2E and rollback gates pass.

## Interview registry read-side — 2026-11-27

The existing `GET /api/workspace` route now has a Worker-native `view=interviews` paginated read contract on the Core ATS/CRM child branch. It is guarded by the Interviews module permission and plan entitlement, uses the immutable request-tenant adapter, calls the service-role-only interview registry RPC, and falls back to the complete tenant workspace compatibility register when relational IDs do not exactly reconcile. This is source parity only; it does not enable a live route flag or prove staging/production behavior. See `docs/RecruitOS-Interview-Registry-Read-API.md`.


### Worker-native AI/Billing source routes — 2026-11-27

| Worker-only endpoint | Methods | Worker-native status | Gate / remaining work |
|---|---|---|---|
| /api/ai/usage | GET | worker-api/aiBillingRoutes.js; durable entitlement + ledger RPC reads | RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED or AI Billing flag; staging pending |
| /api/billing/ai-ledger/refund | POST | Owner-only compensating refund through recruitos_ai_credit_refund_generation | AI Billing flag; PostgreSQL rollback/concurrency and approval E2E pending |

POST /api/ai/usage, unsupported entitlement methods and unsupported ledger mutations are intercepted and return 405/501; they do not silently use JSON settings. GET /api/billing/subscription and POST /api/billing/subscription remain 501. Cashfree webhook/order handlers are not yet registered. The Cashfree route configuration now requires an explicit sandbox environment and all three credential binding names; it still has no handler and cannot create an order or payment.

The new AI generation and AI Billing route groups are source-registered through the Platform Foundation branch but remain disabled by default. GEMINI_API_KEY is a Worker secret binding only; its value is never returned or logged. The last recorded live Cloudflare configuration snapshot states the binding was absent; this run did not access or change Cloudflare secrets. See docs/RecruitOS-Worker-AI-Billing.md.


### Worker fallback guard and route-contract preview — 2026-11-27

- The AI-enabled Worker chain now imports `worker-api/legacyFallback.js` and evaluates it immediately before the legacy proxy. With `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, unhandled `/api` and `/api/*` paths return HTTP 501 `WORKER_LEGACY_FALLBACK_DISABLED`; no upstream request is made. The binding is opt-in, so leaving it unset preserves the temporary rollback proxy.
- `GET /api/health` and `GET /api/edge-health` are Worker-native and return the edge runtime contract. Other methods return 405 with `Allow: GET`. This is the narrow PR #137 health slice, not full API migration.
- `worker-preview-smoke.js` imports `worker-preview.js`, which exercises the real `requestTenant.js`, `routeConfig.js` and `legacyFallback.js` helpers. It runs 11 synthetic contract checks at `/__smoke`; application route handlers are deliberately not attached.
- Cloudflare deployed `recruitos-platform-preview-smoke-20261127` with workers.dev enabled and synthetic-only fixtures. Direct HTTPS invocation was blocked by tool egress policy and telemetry showed no invocation events; deployment is verified, live HTTP execution is not.


## Fresh source-to-Worker parity audit — 2026-11-27

### Node API source on main

The current `main` `server/index.js` contains 22 concrete literal API endpoint paths after excluding structural prefixes and local upstream URLs, plus 10 dynamic route patterns. The PR #163 source branch contains 24 concrete literal endpoints. The inventory includes auth/setup/login/session/logout, health, audit, roles/users and their ID routes, six Platform Admin workspace subroutes, backup/restore, Cashfree webhook, subscription, AI ledger/entitlements, AI models/generation, workspace, documents/retention and settings.

### Current main Worker

Main `worker.js` imports eight platform modules and currently covers auth/session, team/roles/users/audit, workspace, documents/private files, settings and the edge-health path. It still has the hard-coded Render origin and does not yet contain the platform-admin, backup, billing or AI route integrations. The legacy fallback-disable guard is not on main.

### AI-enabled Worker child chain (PR #154 → #156)

The newer child chain has 19 Worker modules and 12 route-config groups. It adds platform-admin, signed backup/restore, Gemini AI generation and AI Billing handlers. The following API parity gaps were confirmed by source inspection:

- `GET /api/ai/models` exists in `server/index.js` but is not registered in the Worker route config and has no Worker handler. With the opt-in fallback guard enabled it returns 501 rather than reaching Render; native model-list parity remains pending with AI Billing.
- `GET /api/billing/subscription` is route-registered but the current Worker dispatch returns `SUBSCRIPTION_READ_NOT_READY` (501).
- `POST /api/billing/subscription` and `POST /api/billing/cashfree/webhook` are route-registered under the Cashfree group, but no native Cashfree handler is attached in this chain; after configuration checks they return 501. AI Billing owns this integration and has been notified on PR #154.
- The route-contract preview deliberately tests these gaps (AI models no-fallback, subscription read 501, Cashfree missing-binding 503 and configured-handler 501). It does not attach application handlers and is not API E2E.

The source inventory is now 16 synthetic checks. Full application route parity, Cashfree/Gemini lifecycle E2E, Supabase staging and frontend compatibility remain release gates. Do not remove the Render fallback until they pass.

### Platform Admin read-only detail and authorization hardening

- `GET /api/platform-admin/workspaces/:tenantId/details` returns only agency metadata, store keys/timestamps and membership counts/role counts. It does not select workspace-store payloads, subscription details or AI-ledger rows.
- `GET .../controls` and `GET .../audit` require an active `platform_admins` record after the request-tenant session and membership checks. Non-admin members receive 403 before any target-tenant read or audit write.
- The Platform Admin UI exposes details and controls as read-only. The control mutation handler and atomic RPC source are present in PR #161; keep the UI mutation disabled until the corrected migration compiles and passes disposable-staging concurrency/rollback tests. Plan, trial and credit mutations remain AI Billing-owned and disabled pending that task's durable contracts.
- This is source/test coverage only; live two-tenant authorization against a disposable Supabase database remains pending.


### Platform Admin controls migration integrity correction — PR #163

Source review of PR #161 found that the draft migration had an unterminated idempotency-key regex literal, omitted the request-hash regex from the function's initial validation block, and contained duplicated trailing PL/pgSQL function fragments after the function comment. The migration must not be applied from PR #161 as-is.

PR #163 replaces it with one complete function body, validates both the 16–128 character idempotency key and 64-character lowercase SHA-256 request hash, and adds regression checks for quote closure, one function definition and one dollar-quote pair. The corrected migration remains source-only until PostgreSQL compilation and runtime tests pass in disposable staging.


## Live Cloudflare and Render runtime recheck — 2026-11-28

Read-only inspection used the RecruitOS Cloudflare connection only. The live production Worker script is \`recruitos\`; its script metadata was modified at 2026-11-25T09:06:10Z and its latest listed deployment is \`4146ca2d-2405-4c8d-a228-719352364bbf\` at 2026-11-25T08:04:02Z.

- No \`RECRUITOS_WORKER_*_ROUTES_ENABLED\` bindings are present on the live Worker.
- \`RECRUITOS_DISABLE_LEGACY_API_FALLBACK\` is present and false.
- Neither \`RECRUITOS_API_ORIGIN\` nor \`RECRUITOS_PREVIEW_API_ORIGIN\` is bound; the current source's hard-coded Render default remains the effective legacy origin.
- Only secret binding names were inspected; secret values were not read. Present secret binding names are \`RECRUITOS_DOCUMENT_ENCRYPTION_KEY\`, \`RECRUITOS_SETUP_TOKEN\` and \`SUPABASE_SECRET_KEY\`.
- The isolated \`recruitos-platform-admin-controls-smoke-20261128\` script has zero bindings; its latest listed deployment is \`f061a51f-bd60-4158-a0ec-f116458dcc5d\`. It is a synthetic smoke harness, not the full application Worker or a Supabase-backed staging deployment.
- No direct live HTTP response was verified in this run. A deployed script/version is not a route smoke-test pass.

The exact Render service \`recruitos-api\` (\`srv-dbuut5jl550s73bocf9g\`) remains active, unsuspended, on \`main\`, with auto-deploy off. No service or routing change was made.

**Release consequence:** do not enable production route flags, remove the fallback, or delete the Render service until the full application Worker is deployed to isolated staging and its real route-family smoke/E2E tests pass.


## Platform Foundation refresh — 2026-11-28 (PR #163 branch)

### Source comparison

- Current `main` `server/index.js` blob: `3c88910bdd8b1a3c3adacecf091836c0f36818ec`.
- Current `main` `worker.js` blob: `a62684bb4f5d2eeabd7a4af41b582a1a277b664f`; it imports eight platform modules (auth/session, private documents, workspace, team/users/roles/audit and settings).
- The route-parity test's exact extraction finds 22 concrete literal endpoints on `main` and 24 on the PR #163 source branch. The two branch-only endpoints are `/api/ai/extract-resume` and `/api/documents/retention/review-required`. Existing route-parity regression coverage remains the source inventory gate.
- Main still has `PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com'` and uses it when `RECRUITOS_API_ORIGIN` is absent. No production route or Worker configuration was changed.

### Platform child-chain coverage

The PR #163 branch `worker.js` blob is `aad698075f9f900bbea34a53b9a841001e48d0ef`; it adds source imports for signed backup/restore, Platform Admin, fallback guard, AI generation and AI Billing in addition to the eight main platform modules. Its route config has 12 groups. These are feature-flagged source handlers, not live production parity.

- Platform Admin: status, workspace registry, metadata-only details, controls read, audit read and atomic controls PATCH are source-registered. The controls RPC is SECURITY DEFINER with `search_path = pg_catalog, pg_temp`, explicitly qualified relations, active-admin recheck, advisory idempotency lock and one transaction for controls/settings/audit. Migration remains unapplied.
- Backup/restore: signed Worker module is source-registered; build-phase owner direction means no heavyweight customer-data export work is being pursued absent discovered data.
- AI generation/AI ledger reads: present on the #154-based platform chain, but overlap with the newer #157-based AI Billing implementation remains unresolved.
- Cashfree/subscription lifecycle: not yet attached to this platform chain. The separate #164/#167 chain adds the billing lifecycle/Cashfree contract and webhook event aliases; it is based on #160/#157/#139, not this #163 chain.
- AI models listing and remaining Node API methods are not yet proven native. Unsupported routes must remain fail-closed; do not enable flags or fall back silently.

### Sibling branch reconciliation

- PR #163: base PR #161; latest head `cf4b02a89f9509a7ddd8ff6320c369436b2fa973`.
- PR #167: base PR #164 exact head `7106cbb8202f88ae1d9bd2d00765f8a788073e1b`; latest head `a32d3836b08bbe576f63ed01304f33ed7e85799c`.
- The AI generation/reservation code in #154 and #157 overlaps in `aiCreditRepository.js`, `aiGenerationRoutes.js`, `routeConfig.js` and `worker.js`. Do not cherry-pick or retarget these branches until AI Billing names one authoritative implementation and provides a file-level migration/test plan. Coordination comments were posted on #163 and #167.

### Isolated runtime smoke boundary

The new synthetic Worker harness is committed as `worker-api/platformAdminRuntimeSmokePreview.js` and `worker-api/platformAdminRuntimeSmokePreview.test.js`. Cloudflare deployed script `recruitos-platform-admin-runtime-smoke-20261128` with zero bindings/secrets (deployment `43012a8f-3e75-4d4f-8262-6609dd76429a`, version `8d3b89ee-7bee-4053-a688-ce7405cd60f7`). A temporary one-minute Cron trigger was removed and the schedules API returned an empty list. The available execution clients were blocked before HTTP reached the Worker; Observability returned zero events. **The script is deployed, but its 14-case edge smoke has not been observed executing.**

The focused migration regression test `node --test worker-api/platformAdminControlsMigration.test.js` was run against the exact committed SQL/test blobs in Node 22.16 and passed 8/8. Full repository tests, build/lint, PostgreSQL compilation, disposable Supabase E2E and actual HTTP smoke remain pending.


### Additional Node endpoint discovered in the PR #163 source chain

The current #163-branch `server/index.js` adds `POST /api/ai/extract-resume` (local PDF/DOCX/TXT extraction) and `POST /api/documents/retention/review-required` compared with `main`. The document-retention batch route is already Worker-native in `worker-api/documentRoutes.js`, dispatched by the documents prefix group, and covered by `worker-api/documentRoutes.test.js`; it is not a parity gap. Resume extraction is the remaining AI Billing-owned gap: it is not registered in the Worker route config and has no Worker-native handler yet, so keep it fail-closed when the global fallback-disable binding is enabled and coordinate a Worker-compatible parser/privacy contract with AI Billing. The strings `http://127.0.0.1:11434/api/tags` and `http://127.0.0.1:11434/api/chat` are local Ollama upstream paths inside the Node handler, not RecruitOS API endpoints. The route-parity regression test now explicitly excludes those two local paths rather than treating them as RecruitOS endpoints.


### Fail-closed coverage for the remaining AI resume-extraction gap

`worker-api/legacyFallback.test.js` now includes an explicit `POST /api/ai/extract-resume` regression: with `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, it returns a no-store HTTP 501 `WORKER_LEGACY_FALLBACK_DISABLED` response. The focused Node suite passed 6/6 against the exact committed module/test blobs in Node 22.16. This is safe fallback behavior, not native route parity; AI Billing still owns the Worker-compatible extraction contract.


## Security child-chain ancestry recheck — 2026-11-28

- PR #63 head `048feddc32e77632254570f74295b294339e8644` is the exact base of PR #72.
- PR #72 head `a25fa3664544fb97de946fb7d5383dbb71a5a60a` is the exact base of PR #78.
- PR #78 head `b92ee0869b3750d9ef367ff958d1231a1ba9d04d` is the exact base of PR #81.
- PR #84 base `66fcdfaddb07e4e03b657e6ea54ca29ebd90d225` is 14 commits ahead of PR #81 head and 0 behind; PR #84 adds 11 further commits. Its snapshot-export work is therefore a descendant of the atomic backup/ledger chain, not a divergent sibling.
- PR #47 is based on older backup-restore commit `d5dc489c423470431946308530ed4d544936d5ab`, which is 34 commits behind PR #78 head. Keep #47 separate and do not integrate its unconditional no-fallback change until the newer chain and release gates are reconciled.
- All six related PRs remain Open/Draft/Mergeable. No merge, rebase or force-push was performed.


The PR #163 branch also adds a full Worker integration regression in `worker.test.js` for `POST /api/ai/extract-resume`: with `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true`, the Worker returns HTTP 501 `WORKER_LEGACY_FALLBACK_DISABLED` and the mocked upstream fetch count stays zero. The global guard is source-verified to run before the legacy proxy call (5/5 source assertions). This prevents a Render call after the cutover guard is enabled, but the AI resume-extraction handler itself remains unimplemented and must be resolved before the final fallback is removed.


## 2026-11-28 — Enabled route-family method mismatch guard

A source review found that some route-config matchers were method-specific (auth, audit, AI generation and Cashfree subscription). When a feature flag was enabled but a caller used an unsupported method on a known endpoint, the matcher returned null and the Worker could continue to the legacy proxy if the global fallback-disable binding was not yet enabled.

The route resolver now prefers an exact method match across all enabled route groups, then falls back to a path-family match only when no exact match exists. This preserves overlapping billing semantics: GET /api/billing/subscription selects the billing-read group, while POST selects the Cashfree lifecycle group when both flags are enabled. Unsupported methods for known auth, audit, AI-generation and Cashfree subscription paths remain inside the Worker and receive a native 501/no-upstream response. Unknown auth paths remain unmatched.

Regression coverage in `worker-api/routeMethodFailClosed.test.js` covers the four method-mismatch families, exact billing-group precedence, unknown auth-path rejection, and three Worker-level zero-upstream assertions. These tests are authored in this PR; repository Node execution is still pending.


## 2026-11-28 — Route-method smoke preview evidence

See `docs/worker-route-method-smoke-2026-11-28.md` for the isolated Cloudflare script deployment and validation limits. The new preview contains only `routeConfig.js` and `legacyFallback.js`, uses synthetic values and no bindings, and is not the full application Worker. Node 22.16 focused tests passed 10/10 in an isolated workspace. Direct HTTPS invocation was blocked before reaching Cloudflare and Observability returned zero events; no live edge smoke pass is claimed.


## 2026-11-28 — Source-to-Worker integration audit

The current branch source scan found 27 distinct literal /api path strings and 10 dynamic path matchers in server/index.js. The Worker route registry contains 12 groups. Core ATS/CRM registry reads for candidates, requirements and interviews are served through /api/workspace query views (view=candidates, view=requirements, view=interviews) by worker-api/workspaceRoutes.js; that handler is imported and dispatched by worker.js, so these are not separate top-level API paths.

### Current PR #163 / #170 platform branch

- Auth/session, workspace, team/users/roles/audit, settings, documents/private storage, backup/restore, platform-admin read/controls, AI generation and AI billing reads have Worker handlers or explicit fail-closed guards.
- The global fallback guard remains available for cutover, but production flags are not enabled.
- /api/ai/models and /api/ai/extract-resume are not yet registered in this platform branch; AI Billing owns their implementation.
- /api/billing/cashfree/webhook and /api/billing/subscription have route definitions in the separate AI Billing branch but the #163 platform branch does not yet import/dispatch handleBillingLifecycleRoute.
- Platform Admin plan/trial/credit mutations remain unimplemented/fail-closed; AI Billing owns plan/trial/credit lifecycle semantics.
- PR #170 adds exact-method-first, path-family fallback matching for method-specific route groups. This guard is not yet present in the separate AI Billing routeConfig branch and must be preserved during integration.

### AI Billing sibling chain — integration findings

- PR #164/#167 add Worker-native billingLifecycleRoutes, Cashfree sandbox provider/repository and Worker dispatch for billing-lifecycle, cashfree-webhook and billing-read groups.
- The #167 routeConfig currently has method-specific matchers without the #170 path-family fallback. Port the #170 behavior when the chains are consolidated, preserving GET subscription -> billing-read and POST subscription -> Cashfree precedence.
- PR #169 adds worker-api/aiCreditAdjustmentRoutes.js and tests, but its changed-file list does not include worker.js or routeConfig.js; the new handler is not yet registered in the #167 Worker entrypoint. A follow-up must add the feature flag, route matcher, dispatch and zero-upstream tests.
- Do not merge or cherry-pick these overlapping Worker/routeConfig branches blindly. Keep the billing owner responsible for its business logic and reconcile exact file diffs before consolidation.

### Remaining route parity gates

1. Integrate the #164/#167 Cashfree lifecycle dispatch with the platform #163/#170 security base.
2. Register and test the #169 AI credit adjustment route after owner review.
3. Implement or explicitly fail-closed /api/ai/models and /api/ai/extract-resume on Worker; AI Billing owns these.
4. Run the full repository test/build/lint suite and disposable Supabase + Cloudflare staging.
5. Only after all route families pass staging and production smoke, remove the Render fallback.


### AI route compatibility detail

A targeted source read of server/index.js confirms:
- GET /api/ai/models currently queries the Node-local Ollama endpoint at 127.0.0.1:11434/api/tags. That implementation cannot be copied literally into a Cloudflare Worker; AI Billing must define a Worker-native model-discovery contract or keep the path explicitly fail-closed.
- POST /api/ai/extract-resume is a separate Node route. The current #163 and #167 Worker aiGenerationRoutes.js only handles POST /api/ai/generate; it does not cover resume extraction.
- This exact gap and the #170 method-guard dependency were sent to the AI Billing owner on PR #167. No AI implementation was duplicated in the platform branch.


## Worker request-body streaming hardening — 2026-11-28

The auth/session, team/users/roles, workspace, settings and document Worker handlers now share `worker-api/readJsonBody.js`. The parser rejects an oversized declared Content-Length before reading, enforces the byte cap during stream consumption, cancels an oversized stream, decodes UTF-8 in fatal mode, and accepts only JSON objects. Existing route-specific limits remain: 16 KiB auth/team, 100 KiB settings, 10 MB workspace and 24 MB documents. Both team role mutation paths that previously called `request.json()` now use the bounded parser. The shared parser has 10 regression cases; a team integration test asserts oversized role/user mutations do not persist. These tests are authored; exact branch Node execution remains pending.


## Isolated body-reader preview deployment — 2026-11-28

Cloudflare accepted the no-binding smoke Worker `recruitos-request-body-smoke-20261128-r11` (deployment `f12df118-08aa-423e-814c-7d209f095617`, version `b17d6a80-81f4-42e7-8c8b-2e2dc3192b42`). It imports the committed bounded parser and runs ten synthetic cases from `worker-api/readJsonBodyPreviewSmoke.js`. Workers.dev is enabled, Preview URLs disabled, and the script has no bindings or secrets. Live HTTP execution remains unverified: the web client and container could not reach the hostname and Cloudflare telemetry showed zero events. A temporary Cron was removed and the schedules list is empty. This is deployment evidence only, not a passing edge smoke test.


## 2026-11-28 — Worker team write atomicity

On the PR #175 descendant branch, `GET/POST/PATCH/DELETE /api/users`, `GET/POST/PATCH/DELETE /api/roles`, and `GET /api/audit` continue to use the existing Worker-native team handler. User and role mutations now call tenant-bound `replaceUsersWithAudit` / `replaceRolesWithAudit` RPC adapters. The new SQL transaction appends the corresponding audit event with the store update; user membership suspension/removal also triggers durable-session revocation in the same transaction.

The new migration is not applied. Node route/repository tests are authored but must be run from a complete checkout; PostgreSQL compilation, same-tenant concurrency, rollback-on-audit-failure and two-tenant staging remain pending. Do not enable `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED` until those gates pass.


## Unsupported audit methods

`/api/audit` is a known Worker team route family. The Worker dispatches the path for all methods; `GET` reads the tenant audit store and every other method returns a native `405 Allow: GET` before authentication/storage access. This prevents unsupported `POST/PUT/PATCH/DELETE /api/audit` requests from falling through to the legacy Render proxy while fallback is enabled.


## 2026-11-28 — Strict team mutation JSON types

A source review of the PR #177 team handler found JavaScript truthiness coercion on security-sensitive booleans: values such as the string `"false"` became `true` for role `canEdit` / `canManageTeam`, and a string user `active` value was coerced rather than rejected. The Worker now requires JSON booleans for these fields. Role creation also rejects non-array/unknown module lists instead of silently filtering them. Regression tests cover string booleans, numeric/null active values, invalid modules, and no-persistence behavior. This is a request-contract hardening change only; no schema, tenant data, feature flags or production bindings change.


## 2026-11-28 — Strict team mutation JSON types

The Worker team API no longer coerces untrusted JSON values into authorization-sensitive booleans. Role create/update requires actual JSON booleans for `canEdit` and `canManageTeam`; user PATCH requires an actual JSON boolean for `active`. Role creation rejects non-array and unknown module values. Regression tests cover string `"false"`, numeric/null active values, invalid module lists and no-persistence behavior.

An isolated Workers.dev harness, `worker-api/teamBooleanValidationPreviewSmoke.js`, exercises the exact committed `teamReadRoutes.js` handler with synthetic in-memory stores. It uses stubs only for unrelated password-hash and entitlement dependencies; no Supabase, production secret, or Render connection is present. Its results must be recorded only after an actual Cloudflare invocation or scheduled execution is observed.


### Strict team JSON validation preview — 2026-11-28

A separate RecruitOS-account Worker was uploaded from the PR #179 branch:
- Script: `recruitos-team-boolean-validation-smoke-20261128-r11`
- Deployment: `15b776a1-2b50-4916-83d5-236ca881ff16`
- Version: `c3739bb0-89d9-43b2-b917-08f58bb02012`
- workers.dev enabled; Preview URLs disabled.
- Zero bindings, zero secrets, no Supabase or Render connection.
- The harness imports the exact committed `teamReadRoutes.js` and `readJsonBody.js`; only password-hash and entitlement helpers are stubbed because the tested invalid inputs return before those helpers are called.
- A temporary one-minute Cron was configured and then removed; the schedules API now returns an empty list. Observability showed zero events for this script, and direct workers.dev access was blocked by the available HTTP clients. The deployment is confirmed, but the 11 synthetic scenarios are **not** marked as executed.


## 2026-11-28 — Verified AI/Billing preview runtime and integration boundary

A read-only Cloudflare Observability query independently verified the existing PR #173 preview:
- Worker: `recruitos-app-migration-preview-20261128-r11b`
- Deployment: `cfe7b66c-2b2a-46d1-9a31-ec6400541f72`
- Version: `005844d6-2671-4f94-a686-7669ba668918`
- Event timestamp: `2026-11-27T22:49:36.173Z`
- Structured result: `RECRUITOS_APP_RUNTIME_SMOKE`, 16/16 route/method/auth-gate cases passed, `upstreamRequestCount=0`, `noUpstream=true`.

Scope is synthetic route dispatch, method handling, unauthenticated gates and fallback prevention only. It does not prove authenticated CRUD, Supabase persistence, billing settlement, two-tenant isolation or frontend E2E.

Integration boundaries:
- PR #164/#167 register subscription, Cashfree and billing-read handlers.
- PR #169/#173 add FIFO credit grant/revoke accounting and Worker registration; keep the legacy arbitrary-delta POST closed until the UI contract is migrated.
- PR #172/#176 add AI-credit top-up settlement and exact raw-byte Cashfree webhook verification via a separate `readBillingBody.js` helper. Preserve it alongside PR #175's platform `readJsonBody.js`.
- PR #170 contributes exact-method-first/path-family fail-closed routing.
- PR #175 contributes bounded platform JSON reads.
- PR #177 contributes atomic user/role + audit writes.
- PR #179 contributes strict boolean/module request validation.

These branches have overlapping `worker.js`, `routeConfig.js`, tests and roadmap files. Reconcile those exact files into one dependency chain; do not blind-merge or overwrite one sibling's registration/security behavior. Keep all feature flags off until disposable PostgreSQL and authenticated Worker staging pass.


## 2026-11-28 — Worker settings atomicity

The Worker-native `PUT /api/settings` handler no longer performs separate settings and audit-store writes. It calls `replaceSettingsWithAudit`, which dispatches to the tenant-bound `recruitos_replace_workspace_settings_with_audit` RPC. The handler fails closed when the adapter is missing, returns HTTP 409 for an optimistic snapshot conflict, and performs no write for a no-op update. The RPC rechecks the active owner inside the transaction, preserves non-editable settings metadata, validates the audit field list against the actual diff, and commits settings plus audit together.

The migration `20261128130000_recruitos_atomic_settings_store_audit.sql` is source-only and unapplied. The `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED` flag remains off; no production Worker or Render routing change was made. Focused Node execution and disposable PostgreSQL staging remain pending.

## 2026-11-28 — AI model discovery sibling PR update

PR #182 now contains a Worker-native authenticated `GET /api/ai/models` implementation on the separate AI Billing chain (child of PR #180). It returns only the configured Gemini model identifier without probing the provider or exposing the secret, and remains behind the default-off AI generation flag. This code is not yet integrated into the Platform Foundation chain. Preserve the exact-method-first/path-family fail-closed guard from PR #170 and the bounded Worker body handling from PR #175 when reconciling shared `worker.js` and `routeConfig.js` files. `POST /api/ai/extract-resume` remains unimplemented in Worker mode; PR #182 keeps file upload disabled there until a consent-aware extraction contract is delivered.

Settings atomicity preview deployment evidence is in `docs/worker-settings-atomic-smoke-2026-11-28.md`. The dedicated RecruitOS Cloudflare Worker has no bindings/secrets and uses only synthetic in-memory data. Deployment is confirmed; real edge invocation remains pending because the first scheduled-invocation query returned no rows.

## 2026-11-28 — source-to-Worker route-family recheck

A literal-string scan found 27 API path strings in `server/index.js`, 21 in `worker.js`, and 25 in `worker-api/routeConfig.js`. These counts are not a direct parity verdict because several routes are implemented by dynamic path-family handlers rather than repeated literal strings.

Confirmed Worker-native dispatch includes `authSessionRoutes`, `workspaceRoutes`, `teamReadRoutes`, `settingsRoutes`, `documentRoutes`, `platformAdminRoutes`, `aiGenerationRoutes`, `aiBillingRoutes`, and `backupRoutes`. Platform Admin status/workspace paths and document retention paths are handled by their path-family handlers. The AI Billing handler currently covers entitlements, AI-ledger reads and owner refunds.

Important remaining billing gaps on this platform base: `billingReadRoutes.js` exists but is not dispatched by `worker.js`; `GET/POST /api/billing/subscription` still returns explicit HTTP 501 placeholders. The `cashfree` route group is registered in `routeConfig.js`, but has no dedicated Worker handler in this base and is caught by the generic HTTP 501 fail-closed branch. The sibling AI Billing PRs #164/#167 must integrate the durable subscription lifecycle and raw-byte Cashfree webhook handler into the platform chain; until then these are not native parity.

Known remaining AI route gaps: `GET /api/ai/models` is implemented in sibling PR #182 but not yet integrated into this chain; `POST /api/ai/extract-resume` remains unimplemented in Worker mode pending the consent-aware extraction contract. The hard-coded Render origin remains in `worker.js`; no fallback removal is authorized until all sibling routes and staging are accepted.

## 2026-11-28 — additional platform write/audit gaps for next integration pass

- `workspaceRoutes.js`: candidate, interview, submission and placement paths use their relational RPCs, but the generic workspace-update branch still calls `writeStore('workspace')` followed by a separate audit append. Add a tenant-bound expected-snapshot workspace+audit RPC before enabling the route in production.
- `documentRoutes.js`: document metadata mutations still write the documents store and audit store separately. Some paths also delete Storage objects before the audit append. A safe follow-up needs a tenant-bound documents+audit transaction, staged uploads with compensating cleanup on RPC failure, and deletion of superseded Storage objects only after the metadata/audit commit succeeds. Keep the bucket private and never expose object keys.
- `authSessionRoutes.js`: owner bootstrap uses an atomic `bootstrapOwner` repository call for the user but appends its audit event afterward. Move the initialization audit into the bootstrap RPC so owner creation and its audit cannot diverge.
- `billingReadRoutes.js`: subscription/trial logic still has separate settings/audit writes and is not currently dispatched by `worker.js`; this remains sibling AI Billing ownership.

These are recorded as follow-up P0 integration work, not marked complete by PR #183.


## 2026-11-28 — Generic workspace write atomicity child

The generic compatibility-snapshot branch of `PUT /api/workspace` now calls `replaceWorkspaceWithAudit` and no longer performs separate `writeStore('workspace')` and audit-store writes. The proposed migration `20261128140000_recruitos_atomic_workspace_store_audit.sql` compares the expected snapshot under the tenant agency lock, rechecks active membership/user/role and module permissions, and commits the workspace and audit payload together. Specialized candidate, interview, submission, placement and incentive RPC paths remain unchanged. This is source implementation only: the migration is unapplied, the route flag remains off, and PostgreSQL staging plus authenticated Cloudflare CRUD/two-tenant tests are still required.


## Parallel route-file integration dependency — 2026-11-28

Core ATS PR #151 adds the tenant-scoped Placements read projection in `workspaceRoutes.js` and `tenantStore.js` from the older #145 chain. Platform PR #186 adds the generic workspace/audit atomic write adapter to those same files from the #183 chain. Keep both capabilities in the eventual integration branch: `listPlacementRegistry`/the placements read view and `replaceWorkspaceWithAudit`/the generic write path. PR #184 only wires the Interviews UI and stays default-off. No parallel branch was merged or cherry-picked in this run.


## Node compatibility path comparison — 2026-11-28

The Worker generic `PUT /api/workspace` path now uses the atomic `replaceWorkspaceWithAudit` RPC. The Node compatibility handler in `server/index.js` still uses its legacy `workspaceQueue` write followed by `persistAuditEvents` for the generic snapshot branch; specialized candidate/interview/placement lifecycle branches already use their existing atomic cloud RPCs. This is intentionally retained as the rollback compatibility path for now, but it is not yet persistence-parity with the Worker generic branch. Do not enable the Worker workspace flag until the new migration is applied and verified in disposable staging; do not remove the Node/Render fallback until all required Worker routes and authenticated staging pass.
