# RecruitOS Cloudflare route parity inventory

**Observed:** 2026-11-27  
**Source:** PR #115 consolidation head `d3fff523ef4f3a681fb0dfec975b230d3a94681f`, plus the separate Worker AI implementation in PR #136.  
**Status:** route parity is incomplete. Render fallback must remain until all migration, data, staging and production gates pass.

## Source snapshot

| Source | Git blob SHA |
|---|---|
| `server/index.js` | `2b322eac78995fdabc7ce94c01a8c6369c1ca749` |
| `worker.js` | `aa693c9041811b2ab32c739a553ca69be28c89f8` |
| `worker-api/routeConfig.js` | `3feed7413446a463fe6a5ca7071a0fc32241ecff` |
| PR #136 `worker-api/aiGenerationRoutes.js` | `0d850017224b41f1c6c6a61348f00ece815e9290` |
| PR #136 `worker-api/aiCreditRepository.js` | `17af636f692610b471f2bb8d8ab0b9a8ee58b3c9` |
| PR #136 `worker-api/geminiProvider.js` | `ef97707eca3a1bffc0d29756b355d3d60b1ecec7` |

The legacy API exposes **45 method/path combinations** across the route families below. This inventory is based on source declarations, not successful runtime requests.

## Legacy API route inventory

| Family | Methods and paths | Current Worker state |
|---|---|---|
| Health | `GET /api/health` | Not parity: Worker exposes `GET /api/edge-health`, a different path and a Worker-only health check. |
| Auth/session | `GET /api/auth/setup-status`, `POST /api/auth/setup`, `POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout` | Native handler exists behind `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED`; method/path set matches. Runtime/session and tenant staging tests remain. |
| Audit | `GET /api/audit` | Native team-read handler exists behind `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`. |
| Platform admin | `GET /api/platform-admin/status`, `GET /api/platform-admin/workspaces`, `GET/PATCH /api/platform-admin/workspaces/{tenantId}/controls`, `PATCH /api/platform-admin/workspaces/{tenantId}/plan`, `PATCH /api/platform-admin/workspaces/{tenantId}/trial`, `POST /api/platform-admin/workspaces/{tenantId}/credits`, `GET /api/platform-admin/workspaces/{tenantId}/audit`, `GET /api/platform-admin/workspaces/{tenantId}/details` | Not native parity. `routeConfig.js` has a platform-admin descriptor, but `worker.js` imports and dispatches no platform-admin handler. |
| Roles | `GET/POST /api/roles`, `PATCH/DELETE /api/roles/{roleId}` | Native team handler supports these methods behind the team flag. |
| Users | `GET/POST /api/users`, `PATCH/DELETE /api/users/{userId}` | Native team handler supports these methods behind the team flag. |
| Backup | `GET /api/backup`, `POST /api/backup/restore` | Native handler exists behind `RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED`, requiring Supabase, tenant, document-encryption and backup-signing bindings. Not runtime-verified. |
| Cashfree webhook | `POST /api/billing/cashfree/webhook` | Not native parity. `routeConfig.js` has a Cashfree descriptor, but `worker.js` has no Cashfree webhook handler dispatch. |
| Subscription | `GET/POST /api/billing/subscription` | A gated Worker handler exists, but its current implementation uses an isolate-local `subscriptionQueue` and JSON `settings` writes. It is not durable cross-isolate subscription parity and must remain disabled. |
| AI ledger | `GET/POST /api/billing/ai-ledger` | Native read only: Worker dispatches GET. POST remains unported. |
| Entitlements | `GET /api/billing/entitlements` | Gated handler exists but currently resolves plan/usage from JSON workspace settings and legacy ledger helpers; not the required durable plan-versioned snapshot. Keep disabled. |
| Settings | `GET/PUT /api/settings` | Native handler exists behind `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED`. |
| AI resume extraction | `POST /api/ai/extract-resume` | No Worker-native handler in the current entrypoint. |
| AI model discovery | `GET /api/ai/models` | Legacy route calls local Ollama; no Worker-native parity. |
| AI generation | `POST /api/ai/generate` | PR #136 contains a Worker-native review-first handler/provider/repository, but it is not imported or dispatched by the current `worker.js`. It also requires durable entitlement and DPDP consent/audit adapters that are not yet implemented. |
| Workspace | `GET/PUT /api/workspace` | Native handler exists behind `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED`; currently stores the monolithic workspace snapshot. |
| Documents | `GET/PUT/POST /api/documents`, `POST /api/documents/retention/review-required`, `PATCH /api/documents/{documentId}/retention`, `DELETE /api/documents/{documentId}` | Native handler has matching method/path branches behind the document flag and encryption key. Private-file staging, tenant isolation and signed-in E2E remain. |

The route inventory contains 45 method/path pairs. ATS/CRM entities such as clients, requirements, candidates, submissions, interviews, offers, placements and invoices are currently represented inside the monolithic `/api/workspace` payload rather than separate legacy HTTP route families. Their relational migration and end-to-end parity are separate release gates; a successful workspace GET/PUT does not prove those normalized workflows are migrated.

## Worker route registration findings

The current `worker.js` imports and dispatches auth/session, documents, workspace, team, settings, billing-read and backup modules. The route configuration also describes `platform-admin`, `cashfree` and `ai-usage` groups, but there is no corresponding handler import/dispatch in this entrypoint. A configuration descriptor is not an implemented route. Do not enable those flags.

PR #136's AI generation module is a separate PR branch and is not part of the PR #115 Worker entrypoint. Platform Foundation owns `worker.js` and `worker-api/routeConfig.js`; route registration must be a coordinated PR, not an edit from this task.

The current billing-read handler imports legacy entitlement/subscription helpers and writes JSON settings. Its isolate-local queue is not a cross-isolate transaction. Keep `RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED` and payment routes off until durable plan-versioned subscription/entitlement RPCs, idempotent webhook processing and concurrency/rollback tests exist.

## Render fallback — intentionally retained

The Worker still defines `PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com'`, falls back to it when `RECRUITOS_API_ORIGIN` is absent, and forwards unhandled `/api/*` requests with `fetch(upstreamRequest)`.

Do not remove this fallback yet: route parity, production tenant identity, complete data/private-file backup, disposable staging E2E, production Worker deploy/smoke and rollback readiness have not been evidenced. Do not delete the Render service.

## Required route-by-route release evidence

For every method/path above, the staging matrix must record:
- native Worker handler and feature flag;
- authenticated actor/role and tenant derived from the durable session;
- database/RPC and RLS/grant boundary;
- request/response compatibility and status codes;
- idempotency, audit and failure/rollback behavior;
- two-tenant isolation;
- executed Cloudflare Worker runtime test evidence.

The production smoke matrix must then show every route served without Render upstream requests. Only after that evidence, encrypted backup verification and a tested rollback plan may the fallback be removed and the exact Render service considered for deletion.

## Known configuration blockers

- Render's `RECRUITOS_TENANT_ID` was not available through the connected Render read operation; see `docs/RecruitOS-Production-Data-Source-Inventory.md`.
- PR #135's latest recorded Cloudflare inventory reported no `GEMINI_API_KEY` Worker secret. This run had no Cloudflare secret-list/read capability to re-verify presence; no secret value was accessed or changed.
- No disposable Supabase development branch exists for staging database concurrency/rollback tests.
- No Cloudflare Worker runtime deployment or production smoke was performed.

**Cutover decision: BLOCKED.** Keep Render fallback and service intact.
