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
| GET /api/platform-admin/status, GET /api/platform-admin/workspaces | worker-api/platformAdminRoutes.js (added in this child) | Implemented behind RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED; membership is checked in the configured request tenant, admin identity is checked in platform_admins, registry reads are metadata-only and globally scoped only after admin authorization. The Worker status response advertises read-only capabilities and PlatformAdmin.jsx disables Manage until detail/control routes exist |
| GET /api/platform-admin/workspaces/:tenantId/controls, PATCH .../controls, GET .../audit, GET .../details | No complete Worker handler yet; unsupported paths return 501 PLATFORM_ADMIN_ROUTE_NOT_IMPLEMENTED when the platform-admin flag is enabled | Platform-owned follow-up; controls mutation needs atomic Supabase RPC and audit transaction |
| PATCH /api/platform-admin/workspaces/:tenantId/plan, PATCH .../trial, POST .../credits | No handler in this child | AI Billing task owns plan/trial/credit behavior; do not duplicate or port here |
| GET /api/roles, POST /api/roles, PATCH /api/roles/:id and role mutations | worker-api/teamReadRoutes.js | Implemented behind team flag; verify full role mutation parity in staging |
| GET /api/users, POST /api/users, PATCH /api/users/:id, DELETE /api/users/:id | worker-api/teamReadRoutes.js | Implemented behind team flag; membership/session revocation runtime tests pending |
| GET /api/backup, POST /api/backup/restore | worker-api/backupRoutes.js + worker-api/backupIntegrity.js | Signed tenant-bound Worker implementation exists; keep RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED off until isolated signed-in two-tenant restore/rollback passes |
| POST /api/billing/cashfree/webhook | No dispatch handler on this branch; enabled route groups return 501 before legacy proxy fallback | AI Billing task owns payment/webhook parity; existing route-config declaration is not proof of implementation |
| GET /api/billing/subscription, GET /api/billing/entitlements, GET /api/billing/ai-ledger | worker-api/billingReadRoutes.js | Implemented behind billing-read flag; sibling AI Billing owns write/payment/ledger behavior |
| POST /api/billing/subscription | Explicit Worker gate returns 501 SUBSCRIPTION_MUTATIONS_NOT_READY before the isolate-local billingReadRoutes queue can run | All Worker subscription writes remain disabled until AI Billing supplies a durable tenant-scoped contract; no billing mutation logic was changed here |
| POST /api/billing/ai-ledger | No Worker write handler; the billing-read route gate now matches all methods and returns 501 for this unsupported write when enabled | AI Billing task owns ledger mutations; no write logic was changed here |
| GET /api/settings, PUT /api/settings | worker-api/settingsRoutes.js | Implemented behind settings flag |
| POST /api/ai/extract-resume, GET /api/ai/models, POST /api/ai/generate | No Worker handler in this branch | AI provider/runtime ownership; do not add Gemini or credit logic in this platform child |
| GET /api/workspace, PUT /api/workspace | worker-api/workspaceRoutes.js | Implemented behind workspace flag; full data parity and concurrency staging remain |
| GET /api/documents, PUT /api/documents, POST /api/documents, retention and document-id subroutes | worker-api/documentRoutes.js + worker-api/privateFileStorage.js | Implemented behind document flag; private-file staging/key recovery E2E remains |
| GET /api/ai/usage (Worker route-config entry) | No dispatch handler in this branch; enabled route group returns 501 before legacy proxy fallback | AI Billing task owns usage/credit contract; route-config declaration alone is not parity |

## Worker-only readiness endpoints

- GET /api/edge-health: confirms only the Cloudflare Worker runtime; no upstream request.
- GET /api/platform-readiness (added in this child): read-only checks the configured tenant exists in agencies and that workspace_stores, workspace_memberships, recruitos_sessions, platform_admins and platform_admin_audit_events are queryable with the Worker service role. It rejects x-recruitos-tenant-id overrides and returns only boolean check names, never tenant IDs, rows or secrets.

## Safety and rollout rules

1. Keep each RECRUITOS_WORKER_*_ROUTES_ENABLED flag off until its own contract and isolated staging E2E pass.
2. Platform Admin's global workspace registry is permitted only after active platform-admin authorization. Its membership lookup remains filtered by the immutable request tenant; global metadata reads select no workspace payloads.
3. A divergent earlier Worker Platform Admin implementation in PR #21 was reviewed but not copied: its missing-user-store path returned null and could fall through to the legacy proxy. This child instead returns 503 and keeps the enabled route inside the Worker. The platform-admin handler never returns null for an enabled /api/platform-admin/* path. PlatformAdmin.jsx waits for the Worker capability response and renders the registry read-only until detail/control parity exists.
4. Team, settings, workspace, document and billing-read handlers return 503 when the request tenant's users store is missing; backup and platform-admin handlers retain their dedicated 503 codes. No auth-store failure returns null.
5. After native dispatch, any request matched by an enabled routeConfig but not handled by a Worker module returns 501 WORKER_ROUTE_NOT_IMPLEMENTED before the Render proxy. This covers enabled but unwired Cashfree/AI-usage paths and unsupported methods/actions.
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
| `/api/platform-admin/workspaces/:tenantId/controls` | GET, PATCH | Not implemented; enabled group returns 501 | Platform; atomic control + audit RPC required |
| `/api/platform-admin/workspaces/:tenantId/plan` | PATCH | Not implemented; no Worker mutation | AI Billing; durable subscription contract required |
| `/api/platform-admin/workspaces/:tenantId/trial` | PATCH | Not implemented; no Worker mutation | AI Billing; durable subscription contract required |
| `/api/platform-admin/workspaces/:tenantId/credits` | POST | Not implemented; no Worker mutation | AI Billing; durable ledger RPC required |
| `/api/platform-admin/workspaces/:tenantId/audit` | GET | Not implemented; enabled group returns 501 | Platform; tenant-authorized audit query required |
| `/api/platform-admin/workspaces/:tenantId/details` | GET | Not implemented; enabled group returns 501 | Platform; metadata-safe detail contract required |
| `/api/roles` | GET, POST | `worker-api/teamReadRoutes.js`, team flag | Platform; mutation concurrency E2E pending |
| `/api/roles/:id` | PATCH, DELETE | `worker-api/teamReadRoutes.js`, team flag | Platform; owner/last-owner invariants need staging tests |
| `/api/users` | GET, POST | `worker-api/teamReadRoutes.js`, team flag | Platform; seat and membership E2E pending |
| `/api/users/:id` | PATCH, DELETE | `worker-api/teamReadRoutes.js`, team flag | Platform; atomic membership/session revocation E2E pending |
| `/api/backup` | GET | Signed tenant-bound Worker backup route | Platform; production tenant and encrypted backup evidence pending |
| `/api/backup/restore` | POST | Signed Worker restore with staged private files and compensation | Platform; disposable signed-in restore drill pending |
| `/api/billing/cashfree/webhook` | POST | No Worker dispatch; fail-closed 501 when enabled | AI Billing; signature/idempotency contract required |
| `/api/billing/subscription` | GET, POST | GET via billing-read route; POST returns 501 before isolate-local mutation | AI Billing; durable subscription RPC required |
| `/api/billing/ai-ledger` | GET, POST | GET via billing-read route; POST returns 501 | AI Billing; atomic ledger mutation contract required |
| `/api/billing/entitlements` | GET | `worker-api/billingReadRoutes.js`, billing-read flag | AI Billing; isolated plan/entitlement parity pending |
| `/api/settings` | GET, PUT | `worker-api/settingsRoutes.js`, settings flag | Platform; production tenant binding pending |
| `/api/ai/extract-resume` | POST | No Worker handler; fail-closed 501 | AI Billing; Gemini/provider and privacy contract required |
| `/api/ai/models` | GET | No Worker handler; fail-closed 501 | AI Billing; provider configuration contract required |
| `/api/ai/generate` | POST | No Worker handler; fail-closed 501 | AI Billing; provider, usage and idempotency contract required |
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


## 2026-11-27 Core ATS/CRM placement read-side

GET /api/workspace?view=placements is implemented in the Node compatibility API and Worker workspace handler on the Core child branch. It requires Placements role permission and plan entitlement, derives tenant identity from server context, calls the service-role-only recruitos_list_placement_registry RPC, and falls back only to the complete same-tenant workspace compatibility register when the full placement snapshot and child-table projections do not reconcile. Search, status/replacement-case filters, relationship filters, date bounds and stable pagination are implemented. The read migration is source-only; Worker route flags, UI cutover, PostgreSQL runtime, two-tenant staging and production behavior remain unverified. See docs/RecruitOS-Placement-Registry-Read-API.md.


## Vendor payout lifecycle on the existing workspace route

PUT /api/workspace remains the registered Worker route. Vendor payout drafts, approvals, cancellations and partial payments are validated by applyVendorPayoutLifecycle in both Worker and Node compatibility code, then persisted atomically with the workspace/placement/incentive transaction using the 19-argument recruitos_record_placement_workflow overload. The Worker tenant-store adapter sends payout, event and payment arrays to the RPC; missing relational persistence returns 503 VENDOR_PAYOUT_PERSISTENCE_UNAVAILABLE.

No new route registration or Render upstream dependency was introduced. Uploaded vendor invoice document IDs are disabled until document-lock persistence is integrated.

## Core finance workspace read parity — 2026-11-27

The existing GET /api/workspace route now supports view=invoices and view=collections in the Core child branch. Both Node compatibility and Worker handlers enforce the corresponding module permission and plan entitlement, parse bounded filters, call the tenant-bound recruitos_list_finance_workspace_registry RPC, and use only the complete same-tenant workspace register when the RPC explicitly reports an incomplete register. The RPC uses a GIN-backed JSONB text-search index, locks the agency/workspace row, verifies unique record IDs (and invoice numbers), and returns stable bounded pages.

This is Worker source parity, not normalized finance persistence or UI cutover. Invoice/payment writes still use the existing workspace compatibility contract; the normalized payment/allocation and invoice-integrity dependency chain remains open. No route-config change is required because both views use the already registered /api/workspace route. The new migration is not applied and the Worker workspace flag remains governed by the existing staging gate.


## Agreement Registry route increment (2026-11-28)

- Existing route reused: `GET /api/workspace?view=agreements` (no new path or Render dependency).
- Worker handler: `worker-api/workspaceRoutes.js`; tenant adapter: `worker-api/tenantStore.js`; RPC: `recruitos_list_agreement_registry`.
- Node compatibility: `server/index.js` and `server/cloudStore.js` use the same query contract and require an explicit `RECRUITOS_TENANT_ID` for the relational read.
- Authorization: Agreements role permission and plan entitlement are checked before the tenant RPC.
- Status: source implementation and focused tests added on the PR #162 child chain; not deployed, not enabled in production and migration not applied.


## Agreement Registry UI and CSV export increment (2026-11-28)

- Existing route reused: `GET /api/workspace?view=agreements`; full-register export is the same route with `export=csv`. No new path or route-config registration is introduced.
- Worker handler and tenant adapter: `worker-api/workspaceRoutes.js` and `worker-api/tenantStore.js`; Node compatibility uses `server/index.js` and `server/cloudStore.js`.
- Export RPC: `recruitos_export_agreement_registry`, a service-role-only wrapper around `recruitos_list_agreement_registry`. It holds agency/workspace shared locks for a transaction-consistent snapshot, caps exports at 5,000 rows, and never returns partial output.
- Authorization: Agreements read permission and plan entitlement apply to pages; CSV additionally requires the current role model's owner/editor export permission. Successful exports append an audit event.
- CSV uses an explicit commercial-field allowlist, formula-injection neutralization and no client GSTIN/address snapshots or private document metadata.
- UI server pagination and Download CSV are gated by `VITE_AGREEMENT_REGISTRY_SERVER_PAGINATION`, default off. No migration, Worker route flag, production deployment or production data change is performed by this child.


## Submission/Pipeline Registry read increment (2026-11-28)

- Existing route reused: GET /api/workspace?view=submissions; no new endpoint path or Render dependency.
- Worker handler and tenant adapter: worker-api/workspaceRoutes.js and worker-api/tenantStore.js; Node compatibility uses server/index.js and server/cloudStore.js.
- RPC: recruitos_list_submission_registry; tenant ID is derived from the Worker repository closure or explicit Node RECRUITOS_TENANT_ID, never from browser input.
- Authorization: Candidates module permission and plan entitlement are checked before persistence access.
- Filters: full-text search, stage, source, candidate, requirement, client, recruiter, vendor, date range and stable bounded pagination. Candidate email/phone are not part of the search vector or response.
- Projection safety: candidate, requirement, submission and append-only pipeline-event identity sets are reconciled before relational rows are served. Only an explicit incomplete-projection marker allows the complete validated workspace compatibility fallback; partial rows are never mixed.
- Nine tenant-prefixed indexes cover candidate/submission search, stable ordering, stage, recruiter, vendor, client, source and date filtering. The service-role-only read RPC pins search_path and performs no mutation.
- Status: source implementation and 27 focused tests are in PR #171. Twelve assertions against the committed query helper passed in an isolated V8 harness. The Node test runner, PostgreSQL replay, two-tenant staging E2E and UI integration remain pending; migration is not applied and no production route flag is enabled.


## DPDP privacy request Worker increment (2026-11-28)

- Worker-only routes: `GET/POST /api/privacy/requests` and `GET/PATCH /api/privacy/requests/:id`; route group `privacy`, flag `RECRUITOS_WORKER_PRIVACY_ROUTES_ENABLED` (default off); `RECRUITOS_PRIVACY_POLICY_VERSION` and `RECRUITOS_PRIVACY_NOTICE_VERSION` are required server bindings.
- Handler/repository: `worker-api/privacyRoutes.js` and `worker-api/privacyStore.js`; domain helper `server/privacyRequests.js` now uses WebCrypto and contains no Node-only crypto import.
- Persistence: `recruitos_privacy_create_request`, `recruitos_privacy_get_request`, `recruitos_privacy_list_requests` and `recruitos_privacy_transition_request`; source migration `20261128070000_recruitos_privacy_request_worker_api.sql` adds tenant-scoped request and append-only event tables.
- Authorization: durable Worker session and configured request tenant; Candidate editors may receive requests, Candidate readers may read summaries, only workspace owner may transition. Tenant/requester/subject IDs are not accepted from the browser; policy/notice versions and due dates are server-controlled; POST requires a tenant-scoped `Idempotency-Key` and server SHA-256 request fingerprint (exact retry returns the original request; mismatched reuse returns 409); POST/PATCH require same-origin Origin; list/detail summaries omit subject/requester references and event evidence is owner-only.
- Concurrency: agency and request row locks, expected timestamp/event-count checks, one-event append and exact duplicate retry recognition. Direct table grants are revoked; RPCs are service-role-only.
- Safety: fulfilment commands return HTTP 501; no candidate consent state, CV retention, access payload or erasure target is changed. When the route flag is disabled, the Worker returns 501 locally and never proxies this new path to Render.
- Status: source implementation and focused tests added on `codex/privacy-request-worker-api-20261128`; no Node/Render compatibility endpoint, UI, migration application, deployment or staging E2E yet.
