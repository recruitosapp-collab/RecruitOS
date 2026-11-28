# RecruitOS Cloudflare API route parity inventory

Verified against server/index.js and the Worker entry point on 2026-11-28, including the coordinated AI/Billing route-registration child PR #164. Current comparison anchors: main b714c7a6840ca05a1760b106e3437d2c2667beba; consolidation PR #115 d3fff523ef4f3a681fb0dfec975b230d3a94681f; backup child PR #119 4bc07569beb61ffac8ae2c5d8fa461dcab75243c. Scope: recruitosapp-collab/RecruitOS only.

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
| POST /api/billing/cashfree/webhook | `worker-api/billingLifecycleRoutes.js` + `worker-api/cashfreeBillingRepository.js` + `worker-api/cashfreeSandboxProvider.js`, dispatched by `worker.js` in PR #164 | Registered behind `RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED`; requires `CASHFREE_ENV=sandbox` and both existing provider bindings. Webhook tenant is resolved only from the signed durable order intent. No sandbox call or runtime verification yet |
| GET /api/billing/subscription | `worker-api/billingLifecycleRoutes.js` + tenant-scoped subscription RPCs, dispatched in PR #164 | Registered behind `RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED`; owner-authenticated and durable. An unprovisioned subscription returns the RPC's unavailable result; no default plan is invented |
| GET /api/billing/entitlements | `worker-api/billingLifecycleRoutes.js` + `recruitos_billing_read` RPC in `20261128010000_recruitos_worker_billing_read_projection.sql` | Owner-authenticated, tenant-locked and plan-versioned. Reconciles expiry; returns 503 when unprovisioned and 402 when the trial/paid/grace period is inactive. Current projection covers plan/AI credits only; seats/jobs/storage, access, limitStatus and catalogue compatibility remain pending. No legacy JSON settings fallback |
| GET /api/billing/ai-ledger | Same durable `recruitos_billing_read` RPC | Returns bounded append-only entries and month-scoped included summary, including net refunds. Purchased/admin/unmetered spendable balances are null until FIFO/expiry reconciliation exists. Owner-only; no subscription seed required. Uses a shared tenant advisory lock against ledger writers |
| POST /api/billing/subscription | `worker-api/billingLifecycleRoutes.js` + tenant-locked trial/cancel/free-plan/order-intent RPCs, dispatched in PR #164 | Registered behind the separate lifecycle flag. Supports `start_trial`, `switch_free`/`switch_to_free`, `change_plan:free`, `cancel`, and `checkout`/`start_checkout`; all plan mutations require immutable plan-version IDs. Client `verify_checkout` is rejected (409); the UI must refresh subscription state after the signed webhook. Paid `change_plan` uses versioned checkout. Checkout is sandbox-only and fails before order-intent creation if sandbox bindings are absent. Published plan versions and disposable PostgreSQL runtime remain prerequisites |
| POST /api/billing/ai-ledger | No registered native adjustment handler | Returns fail-closed 503 (or the billing-read placeholder 503 when that flag is enabled); purchased/admin FIFO adjustment and audit RPC integration remain pending |
| GET /api/settings, PUT /api/settings | worker-api/settingsRoutes.js | Implemented behind settings flag |
| POST /api/ai/generate | `worker-api/aiGenerationRoutes.js` + Gemini provider and durable AI-credit repository | Registered behind `RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED` in the AI/Billing child chain; requires Worker secret, plan-versioned entitlement snapshot and consent RPC. Flag remains off |\n| GET /api/ai/models | `handleAiModelsRoute` in `worker-api/aiGenerationRoutes.js`, dispatched by `worker.js` | Authenticated Gemini model discovery; advertises bounded TXT extraction only when the separate extraction flag is enabled. Requires the Gemini Worker secret; flag remains off |\n| POST /api/ai/extract-resume | `handleAiResumeExtractionRoute` in `worker-api/aiGenerationRoutes.js`, dispatched by `worker.js` | Registered behind `RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED`; UTF-8 TXT only, 200 KB decoded / 280 KB streamed request, local decode only, no file storage, Gemini call or credit reservation. PDF/DOCX remain Node rollback only; flag remains off |
| GET /api/workspace, PUT /api/workspace | worker-api/workspaceRoutes.js | Implemented behind workspace flag; full data parity and concurrency staging remain |
| GET /api/documents, PUT /api/documents, POST /api/documents, retention and document-id subroutes | worker-api/documentRoutes.js + worker-api/privateFileStorage.js | Implemented behind document flag; private-file staging/key recovery E2E remains |
| GET /api/ai/usage (Worker route-config entry) | No native usage projection handler | Returns 503 while disabled and 501 if the placeholder route group is enabled; never proxies to Render. Durable usage-meter read model remains pending |\n| POST /api/billing/ai-credits/refund (Worker-only extension) | `worker-api/aiCreditRefundRoutes.js` + durable reservation/refund RPC adapter, dispatched in PR #164 | Owner-only, explicit confirmation, idempotent generation reference; request body is bounded to 8 KiB. Flag remains off pending staging tests |

## Worker-only readiness endpoints

- GET /api/edge-health: confirms only the Cloudflare Worker runtime; no upstream request.
- GET /api/platform-readiness (added in this child): read-only checks the configured tenant exists in agencies and that workspace_stores, workspace_memberships, recruitos_sessions, platform_admins and platform_admin_audit_events are queryable with the Worker service role. It rejects x-recruitos-tenant-id overrides and returns only boolean check names, never tenant IDs, rows or secrets.

## Safety and rollout rules

1. Keep each RECRUITOS_WORKER_*_ROUTES_ENABLED flag off until its own contract and isolated staging E2E pass.
2. Platform Admin's global workspace registry is permitted only after active platform-admin authorization. Its membership lookup remains filtered by the immutable request tenant; global metadata reads select no workspace payloads.
3. A divergent earlier Worker Platform Admin implementation in PR #21 was reviewed but not copied: its missing-user-store path returned null and could fall through to the legacy proxy. This child instead returns 503 and keeps the enabled route inside the Worker. The platform-admin handler never returns null for an enabled /api/platform-admin/* path. PlatformAdmin.jsx waits for the Worker capability response and renders the registry read-only until detail/control parity exists.
4. Team, settings, workspace and document handlers return 503 when the request tenant's users store is missing; backup and platform-admin handlers retain dedicated 503 codes. Billing lifecycle/refund and billing-read handlers use durable session/RPC checks; entitlement reads reconcile expiry and fail closed without an active published subscription, while ledger reads remain available to an owner. No auth-store failure returns null.
5. After native dispatch, any request matched by an enabled routeConfig but not handled by a Worker module returns 501 WORKER_ROUTE_NOT_IMPLEMENTED before the Render proxy. In addition, every `/api/ai/*` and `/api/billing/*` path without a registered enabled native handler returns a no-store 503; no AI/billing endpoint falls through to Render.
6. Keep the backup flag off until signed-in disposable-tenant export/restore, HMAC tamper rejection, cross-tenant rejection, AI-ledger snapshot consistency, private-file rollback and compensation all pass.
7. Billing/Cashfree/AI-credit mutations remain with the AI Billing task; ATS/CRM and other core records remain with Core Modules.
8. The release workflow preflight checks Cloudflare Worker edge health, and post-deploy verification checks Worker health plus Supabase readiness. It no longer calls the Render API.
9. The hard-coded Render origin in worker.js is deliberately retained as a temporary rollback path. Do not remove it until every route above is Worker-native, staging E2E and restore/rollback pass, and zero Render traffic is evidenced.

## Verification limits

The route-registration tests in PR #164 are authored contract/integration tests with mocked Supabase and Cashfree responses. They do not prove production Worker flags, live Supabase grants/RLS, Cashfree, private Storage, real backup restore, or zero Render traffic. No deployment or workflow run is authorized by this change.


## AI credit admin-adjustment Worker registration — 2026-11-28

- PR #169 supplies the tenant-bound grant/revoke repository and owner-confirmed handler for `POST /api/billing/ai-credits/admin-adjustment`; its legacy arbitrary-delta `POST /api/billing/ai-ledger` contract remains explicitly closed with HTTP 409.
- This integration child registers the handler in `worker.js` and `routeConfig.js` behind the default-off `RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED` flag. The repository tenant is taken only from the immutable request-scoped Worker tenant; the client cannot select a tenant.
- The route resolver now prefers exact method matches, then uses a known-path fallback for enabled method-specific families. This keeps unsupported methods inside the Worker. Exact `GET /api/billing/ai-ledger` still resolves to billing-read; the legacy POST resolves to the adjustment handler only when its flag is enabled.
- The global `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true` guard is now present in this AI/Billing dependency chain too. It runs after native dispatch and before any configured or hard-coded upstream origin is used.
- Staging verification remains required. No production flag, secret, Supabase migration, Cloudflare production Worker or Render service was changed.


## AI credit adjustment registration and full Worker runtime evidence — 2026-11-28

- PR #173 is a Draft child of PR #169 at the exact parent head. It registers the existing owner-approved `handleAiCreditAdjustmentRoute` behind default-off `RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED`, using the request-scoped tenant, durable session repository, tenant workspace store and existing reservation repository.
- Exact method matches are preferred; known-path fallback keeps unsupported methods on enabled auth, audit, billing lifecycle, Cashfree, refund and adjustment route families inside the Worker.
- `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=true` is now wired in the AI/Billing branch after native dispatch and before any upstream proxy.
- `GET /api/billing/ai-ledger` remains billing-read; legacy arbitrary-delta `POST /api/billing/ai-ledger` remains explicitly closed with HTTP 409 when the adjustment route is enabled.
- Full application entrypoint `worker.js` was deployed to isolated RecruitOS Worker `recruitos-app-migration-preview-20261128-r11b` (deployment `cfe7b66c-2b2a-46d1-9a31-ec6400541f72`, version `005844d6-2671-4f94-a686-7669ba668918`), with 40 modules, zero bindings, synthetic-only IDs and fallback disabled.
- Cloudflare Observability confirms the actual Worker Fetch handler ran the 16-case route matrix: **16/16 passed; outbound fetch count 0**. This is real Worker runtime smoke evidence, not a local source assertion.
- Authenticated Supabase CRUD, RPC writes, upload/download, two-tenant isolation, concurrency, migration execution and full frontend E2E remain pending. Production route flags remain unchanged/default-off.


## Compatibility gate — AI credit adjustment UI not yet migrated

- The current Node API still accepts legacy `POST /api/billing/ai-ledger` with `creditsDelta`, `reason` and `idempotencyKey`. `src/WorkspaceModules.jsx` still submits this payload.
- The new Worker grant/revoke handler deliberately returns HTTP 409 for that legacy POST and requires `confirm`, `action`, positive `credits`, plus `expiresAt` for a grant or `grantEntryId` for a revoke.
- This is an intentional safer FIFO grant-lot contract, but it is not yet frontend-compatible. Keep `RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED` off until the workspace UI and its contract tests are migrated, or an explicitly reviewed versioned compatibility design is provided.
- `GET /api/billing/ai-ledger` remains on the Worker billing-read route.
- Node `GET /api/ai/models` and `POST /api/ai/extract-resume` are also still missing Worker-native implementations and remain AI Billing-owned blockers.
