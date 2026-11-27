# RecruitOS Cloudflare API route parity inventory

Verified against server/index.js and the Worker entry point on 2026-11-27. Current comparison anchors: main b714c7a6840ca05a1760b106e3437d2c2667beba; consolidation PR #115 d3fff523ef4f3a681fb0dfec975b230d3a94681f; backup child PR #119 4bc07569beb61ffac8ae2c5d8fa461dcab75243c. Scope: recruitosapp-collab/RecruitOS only.

## Runtime decision

Cloudflare Workers + Supabase is the target runtime. The Render proxy remains only as a temporary rollback path while route parity is incomplete. Do not add new backend features to Render, enable a Worker route flag without its staging contract, or remove the fallback until all route families and rollback gates pass.

The inventory below describes source-level parity, not proof that production flags are enabled or that live Supabase/Cloudflare E2E has passed.

## Route inventory

| Node API route in server/index.js | Worker-native handler on this branch | State / owner |
|---|---|---|
| GET /api/health | GET /api/edge-health is Worker-native; /api/health alias is in separate PR #137, not this branch | Alias pending integration; health does not require Render |
| GET /api/auth/setup-status, POST /api/auth/setup, POST /api/auth/login, GET /api/auth/session, POST /api/auth/logout | worker-api/authSessionRoutes.js | Implemented behind RECRUITOS_WORKER_AUTH_ROUTES_ENABLED; staging and membership/session lifecycle verification pending |
| GET /api/audit | worker-api/teamReadRoutes.js | Implemented behind team flag |
| GET /api/platform-admin/status, GET /api/platform-admin/workspaces | worker-api/platformAdminRoutes.js (added in this child) | Implemented behind RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED; membership is checked in the configured request tenant, admin identity is checked in platform_admins, registry reads are metadata-only and globally scoped only after admin authorization. The Worker status response advertises read-only capabilities and PlatformAdmin.jsx disables Manage until detail/control routes exist |
| GET /api/platform-admin/workspaces/:tenantId/controls, PATCH .../controls, GET .../audit, GET .../details | No complete Worker handler yet; unsupported paths return 501 PLATFORM_ADMIN_ROUTE_NOT_IMPLEMENTED when the platform-admin flag is enabled | Platform-owned follow-up; controls mutation needs atomic Supabase RPC and audit transaction |
| PATCH /api/platform-admin/workspaces/:tenantId/plan, PATCH .../trial, POST .../credits | No handler in this child | AI Billing task owns plan/trial/credit behavior; do not duplicate or port here |
| GET /api/roles, POST /api/roles, PATCH /api/roles/:id and role mutations | worker-api/teamReadRoutes.js | Implemented behind team flag; verify full role mutation parity in staging |
| GET /api/users, POST /api/users, PATCH /api/users/:id, DELETE /api/users/:id | worker-api/teamReadRoutes.js | Implemented behind team flag; membership/session revocation runtime tests pending |
| GET /api/backup, POST /api/backup/restore | worker-api/backupRoutes.js + worker-api/backupIntegrity.js | Signed tenant-bound Worker implementation exists; keep RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED off until isolated signed-in two-tenant restore/rollback passes |
| POST /api/billing/cashfree/order, POST /api/billing/cashfree/webhook | Always-claimed Cashfree route group; fixed-origin sandbox provider adapter exists, but route handler/order RPCs are pending; 503 while disabled/missing sandbox bindings and 501 if enabled before handler registration | AI Billing owns sandbox order creation, signature verification and atomic webhook settlement; no provider call is enabled in this increment |
| GET /api/billing/subscription, GET /api/billing/entitlements, GET /api/billing/ai-ledger | worker-api/billingLifecycleRoutes.js + billingLifecycleRepository.js | Implemented behind durable billing flag/RPC version; reads plan-versioned Supabase snapshots and tenant-filtered append-only ledger; no JSON settings fallback |
| POST /api/billing/subscription | worker-api/billingLifecycleRoutes.js | Durable start-trial, switch-to-Free and cancel-at-period-end RPCs are registered behind billing flag and exact RPC-version binding; no plan versions are seeded, so transitions fail closed until approved plan data exists |
| POST /api/billing/ai-ledger | No Worker write handler; the always-claimed billing lifecycle route returns 405/501 before the legacy proxy | AI Billing still owns purchased/admin adjustments, FIFO allocation, refunds and release reconciliation |
| GET /api/settings, PUT /api/settings | worker-api/settingsRoutes.js | Implemented behind settings flag |
| POST /api/ai/extract-resume, GET /api/ai/models | No Worker handler in this increment | Remaining AI extraction/model-discovery parity; AI Billing owns Gemini generation and credit lifecycle |
| GET /api/workspace, PUT /api/workspace | worker-api/workspaceRoutes.js | Implemented behind workspace flag; full data parity and concurrency staging remain |
| GET /api/documents, PUT /api/documents, POST /api/documents, retention and document-id subroutes | worker-api/documentRoutes.js + worker-api/privateFileStorage.js | Implemented behind document flag; private-file staging/key recovery E2E remains |
| POST /api/ai/generate | worker-api/aiGenerationRoutes.js + aiCreditRepository.js + aiGovernanceRepository.js + geminiProvider.js | Registered in Worker behind AI-generation flag; always claimed and returns 503 before Render proxy if flag, Gemini secret, consent flag or durable RPC-version binding is absent. Reservation uses immutable plan-version snapshot; consent/audit RPC must authorize before Gemini. |\n| GET /api/ai/usage | worker-api/billingLifecycleRoutes.js + billingLifecycleRepository.js | Implemented behind durable billing flag/RPC version; returns plan-versioned included-credit usage only. Purchased/admin buckets remain pending. Always claimed before the legacy proxy. |

## Worker-only readiness endpoints

- GET /api/edge-health: confirms only the Cloudflare Worker runtime; no upstream request.
- GET /api/platform-readiness (added in this child): read-only checks the configured tenant exists in agencies and that workspace_stores, workspace_memberships, recruitos_sessions, platform_admins and platform_admin_audit_events are queryable with the Worker service role. It rejects x-recruitos-tenant-id overrides and returns only boolean check names, never tenant IDs, rows or secrets.

## Safety and rollout rules

1. Keep each RECRUITOS_WORKER_*_ROUTES_ENABLED flag off until its own contract and isolated staging E2E pass.
2. Platform Admin's global workspace registry is permitted only after active platform-admin authorization. Its membership lookup remains filtered by the immutable request tenant; global metadata reads select no workspace payloads.
3. A divergent earlier Worker Platform Admin implementation in PR #21 was reviewed but not copied: its missing-user-store path returned null and could fall through to the legacy proxy. This child instead returns 503 and keeps the enabled route inside the Worker. The platform-admin handler never returns null for an enabled /api/platform-admin/* path. PlatformAdmin.jsx waits for the Worker capability response and renders the registry read-only until detail/control parity exists.
4. Team, settings, workspace, document and billing lifecycle handlers return 503 when the request tenant's users store is missing; backup and platform-admin handlers retain their dedicated 503 codes. AI generation also requires the tenant users store, durable session, plan snapshot and explicit consent audit. No auth-store failure returns null.
5. After native dispatch, any request matched by an enabled routeConfig but not handled by a Worker module returns 501 WORKER_ROUTE_NOT_IMPLEMENTED before the Render proxy. This covers enabled but unwired Cashfree/AI-usage paths and unsupported methods/actions.
6. Keep the backup flag off until signed-in disposable-tenant export/restore, HMAC tamper rejection, cross-tenant rejection, AI-ledger snapshot consistency, private-file rollback and compensation all pass.
7. AI generation and basic subscription lifecycle are now AI Billing-owned Worker handlers. Cashfree orders/webhooks and purchased/admin credit adjustments/refunds remain gated and incomplete; ATS/CRM and other core records remain with Core Modules.
8. The release workflow preflight checks Cloudflare Worker edge health, and post-deploy verification checks Worker health plus Supabase readiness. It no longer calls the Render API.
9. The hard-coded Render origin in worker.js is deliberately retained as a temporary rollback path. Do not remove it until every route above is Worker-native, staging E2E and restore/rollback pass, and zero Render traffic is evidenced.

## Verification limits

The tests added with this child are provider-independent contract tests and fake-fetch adapter tests. They do not prove production Worker flags, live Supabase grants/RLS, Cashfree sandbox credentials, private Storage, real backup restore, or zero Render traffic. No deployment or workflow run is authorized by this change.


## 2026-11-27 AI/Billing route integration note

The AI Billing follow-up is stacked on the Platform Foundation branch and selectively ports the PR #132 reservation/ledger safety and PR #136 Gemini modules. The old Worker billing-read dispatch to JSON settings and isolate-local subscription serialization is removed from the route path. AI generation and AI usage, billing reads, trial/free/cancel actions use durable plan-versioned RPCs. The migration is authored only; no shared Supabase migration or Worker deployment was performed. Cashfree route declarations are fail-closed, the sandbox adapter is present, but native order/webhook handlers and durable order/payment RPCs remain pending.
