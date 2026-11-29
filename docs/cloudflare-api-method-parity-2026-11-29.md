# RecruitOS exact Node / Cloudflare Worker method-parity inventory

**Snapshot:** PR #188 integration branch after the 2026-11-29 opt-in native health-parity implementation. Node source remains `main`; Worker blob is recorded below.  
**Node source:** `server/index.js`, blob `885d5dd34fe1cff049478f4972e070bdd52223ec`.  
**Worker source:** `worker.js`, blob `857c5e5c3fe88ce1a6be393e03905705e670ec7d` (opt-in Node-compatible health handler and Preview isolation).  
**Route registry:** `worker-api/routeConfig.js`, blob `77114d5fef58288e01978d330fa2459cf8d5d680`.  
**Tenant resolution:** `worker-api/requestTenant.js`, Preview-only Supabase credentials and tenant bindings are now enforced before native repository construction.  
**Path reservation/normalization:** `worker-api/legacyFallback.js`, blob `494fbf9c9c0a6c989fae21fdbf9c560a419ae102`.  
**Base:** `main` at `b714c7a6840ca05a1760b106e3437d2c2667beba`.

This is a method-level inventory, not a statement that all native handlers are enabled or accepted for production. The Worker pins its legacy upstream to an exact HTTPS hostname allowlist: production defaults to recruitos-api.onrender.com, while Preview requires its own explicit allowed-host binding. The current Node source has **43 method/path combinations across 32 path templates**. PR #188 has **24 native route-registry method/path registrations (55.8%)**. `GET /api/health` now has an opt-in native handler behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`; it reproduces Node's exact Origin allowlist and configured-tenant `x-tenant-id` checks, and intentionally does not add workspace-suspension enforcement because Node excludes this path from `platform_workspace_controls`. Until the health flag and explicit environment-specific tenant/allowed-origin bindings are configured, it remains on the Node/Render fallback. `GET /api/edge-health` remains separate Worker-local liveness. Thus **19 Node combinations remain without native Worker handlers**: Platform Admin 9, backup 2, billing 6, AI 2. All six route-family flags remain default-off.

## Exact method/path matrix

| # | Node method | Node path template | PR #188 Worker dispatch | Gate / gap |
|---:|---|---|---|---|
| 1 | GET | `/api/health` | Native health behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`; otherwise Node/Render fallback | Requires environment-specific tenant and allowed-origin bindings; mirrors Node Origin and configured-tenant `x-tenant-id` checks; no workspace-suspension check. `/api/edge-health` remains separate Worker-only liveness |
| 2 | GET | `/api/auth/setup-status` | Native auth/session | `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED`; auth E2E pending |
| 3 | GET | `/api/audit` | Native team | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`; audit migration/tenant E2E pending |
| 4 | POST | `/api/auth/setup` | Native auth/session | Owner + membership + session + audit RPC source integrated; PostgreSQL replay pending |
| 5 | POST | `/api/auth/login` | Native auth/session | Password compatibility and rate-limit E2E pending |
| 6 | GET | `/api/auth/session` | Native auth/session | Membership-aware durable session lookup; two-tenant E2E pending |
| 7 | GET | `/api/platform-admin/status` | Missing | Platform Admin dependency chain not integrated |
| 8 | GET | `/api/platform-admin/workspaces` | Missing | Platform Admin dependency chain not integrated |
| 9 | GET | `/api/platform-admin/workspaces/:tenantId/controls` | Missing | Platform Admin dependency chain not integrated |
| 10 | PATCH | `/api/platform-admin/workspaces/:tenantId/controls` | Missing | Platform Admin atomic-controls chain not integrated |
| 11 | PATCH | `/api/platform-admin/workspaces/:tenantId/plan` | Missing | Platform Admin plan lifecycle not integrated |
| 12 | PATCH | `/api/platform-admin/workspaces/:tenantId/trial` | Missing | Platform Admin trial lifecycle not integrated |
| 13 | POST | `/api/platform-admin/workspaces/:tenantId/credits` | Missing | Platform Admin credit adjustment not integrated |
| 14 | GET | `/api/platform-admin/workspaces/:tenantId/audit` | Missing | Platform Admin audit read not integrated |
| 15 | GET | `/api/platform-admin/workspaces/:tenantId/details` | Missing | Platform Admin detail read not integrated |
| 16 | GET | `/api/roles` | Native team | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`; atomic RPC migration source-only |
| 17 | POST | `/api/roles` | Native team | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`; atomic RPC migration source-only |
| 18 | PATCH | `/api/roles/:id` | Native team | Node-compatible `[\\w-]+` ID grammar; atomic RPC migration source-only |
| 19 | DELETE | `/api/roles/:id` | Native team | Node-compatible `[\\w-]+` ID grammar; atomic RPC migration source-only |
| 20 | GET | `/api/users` | Native team | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`; two-tenant CRUD E2E pending |
| 21 | POST | `/api/users` | Native team | `RECRUITOS_WORKER_TEAM_ROUTES_ENABLED`; membership/audit transaction replay pending |
| 22 | PATCH | `/api/users/:id` | Native team | Node-compatible `[\\w-]+` ID grammar; membership/session revocation E2E pending |
| 23 | DELETE | `/api/users/:id` | Native team | Node-compatible `[\\w-]+` ID grammar; membership/session revocation E2E pending |
| 24 | GET | `/api/backup` | Missing | Backup/restore route not integrated; keep separate and gated |
| 25 | POST | `/api/backup/restore` | Missing | Backup/restore route not integrated; restore compensation tests required |
| 26 | POST | `/api/billing/cashfree/webhook` | Missing | Cashfree signature/idempotency route chain not integrated |
| 27 | GET | `/api/billing/subscription` | Missing | Subscription lifecycle not integrated |
| 28 | POST | `/api/billing/subscription` | Missing | Subscription lifecycle not integrated |
| 29 | GET | `/api/billing/ai-ledger` | Missing | AI credit ledger route not integrated |
| 30 | POST | `/api/billing/ai-ledger` | Missing | AI credit mutation route not integrated |
| 31 | GET | `/api/billing/entitlements` | Missing | Billing entitlement route not integrated |
| 32 | GET | `/api/settings` | Native settings | `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED`; atomic settings migration source-only |
| 33 | PUT | `/api/settings` | Native settings | `RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED`; atomic settings/audit replay pending |
| 34 | GET | `/api/ai/models` | Missing | Node uses local Ollama; Worker needs separate provider implementation |
| 35 | POST | `/api/ai/generate` | Missing | Node uses local Ollama; Worker-native Gemini chain not integrated |
| 36 | GET | `/api/workspace` | Native workspace | `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED`; atomic Workspace/ATS reconciliation pending |
| 37 | PUT | `/api/workspace` | Native workspace | `RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED`; atomic Workspace/audit replay pending |
| 38 | GET | `/api/documents` | Native documents | `RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED`; private Storage E2E pending |
| 39 | PUT | `/api/documents` | Native documents | Metadata/audit and Storage compensation are not yet one accepted transaction |
| 40 | POST | `/api/documents` | Native documents | Metadata/audit and private-file staging/compensation are not yet release-accepted |
| 41 | PATCH | `/api/documents/:id/retention` | Native documents | Generic metadata/audit atomicity still pending; PR #64 covers only a specific batch |
| 42 | DELETE | `/api/documents/:id` | Native documents | Private-file delete compensation and recovery still pending |
| 43 | POST | `/api/auth/logout` | Native auth/session | `RECRUITOS_WORKER_AUTH_ROUTES_ENABLED`; session revocation E2E pending |

## Counts and interpretation

- Node method/path combinations: **43**.
- Distinct Node path templates: **32**.
- PR #188 native route-registry registrations: **24**.
- Node combinations without a native PR #188 handler: **19** (Platform Admin 9, backup 2, billing 6, AI 2). `GET /api/health` is registered natively but remains default-off until its tenant/allowed-origin bindings are configured.
- Native registrations are not equivalent to production acceptance: all six route-family flags are default-off, migrations remain unapplied, and authenticated edge tests are outstanding.
- The extra Worker-only `GET /api/edge-health`, Public API v1, and Admin Integrations/Data Migration paths are not Node parity rows; they are additive Worker capabilities and must have their own auth, tenant, method, rate-limit and fallback contracts.
- `GET /api/health` is registered natively behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED`; the flag is default-off and requires explicit environment tenant/allowed-origin bindings. It reproduces Node Origin and `x-tenant-id` checks without adding workspace-suspension enforcement. Until enabled and configured, the normal Node/Render fallback remains authoritative. Do not use `/api/edge-health` as an API-health substitute.

## Route-normalization correction in PR #188

The prior registry lowercased the entire normalized path before method matching. That rejected uppercase resource IDs even though Node's role/user route regex accepts `[\\w-]+`. The current integration change:
- uses normalized candidates only to identify the route family;
- validates methods against the original-case, separator-canonical path;
- rejects percent-encoded path segments and noncanonical slash/backslash shapes;
- restricts role/user item IDs to Node's `[\\w-]+` grammar;
- preserves uppercase IDs while still rejecting uppercase route prefixes and malformed paths.

The exact updated `worker-api/routeConfig.test.js` was executed in an isolated V8 harness against the fetched committed source: **13/13 passed**. This is not a substitute for `npm test`, Vite build, oxlint or full Node/Worker E2E.

## Live configuration snapshot (read-only)

- Production Worker `recruitos`: `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false`; no `RECRUITOS_WORKER_*` flags are present. The last production deployment is version 27 from 2026-11-25 08:04 UTC. Production still permits the legacy path and has not switched to the PR #188 runtime.
- Isolated PR preview `recruitos-cutover-pr188-20261128-run11`: fallback is `true`; all six native route flags are absent/default-off; Supabase URL is a synthetic `.invalid` host; no production secret values are present; no `ASSETS` binding is configured. This preview can exercise fail-closed API/health behavior only after an edge request reaches it; it cannot prove authenticated CRUD or frontend E2E.
- The latest preview deployment annotation is for an older runtime snapshot (`7bb941`), not the current PR #188 code. Cloudflare telemetry query for the preview script returned zero request/event rows in the checked window; external HTTP attempts did not produce a Worker invocation.

## Release gates

Do not enable native route flags or disable production fallback until the latest isolated RecruitOS staging deployment proves:
1. Current-head Worker edge HTTP execution and health response.
2. Existing password compatibility, setup/login/logout, session expiry and revocation.
3. Two-tenant isolation for every store, registry, document and membership lookup.
4. CRUD plus atomic audit rollback/concurrency for team, workspace and settings.
5. Billing/Cashfree signature verification, idempotency, subscription and AI-credit lifecycle.
6. Document upload/download/retention/delete with metadata/audit atomicity and private-file compensation.
7. Synthetic Admin import/export, bounded CSV/XLSX parsing, encrypted chunks, resumable commit reconciliation and tenant binding.
8. Frontend E2E against a real isolated asset build and disposable Supabase project.
9. Observability and rollback to the live Render standby.

Render remains active as standby. No production binding, Render service, production database, migration or customer data was changed by this inventory.


## Run 18 health contract correction

Historical Run 18 pre-implementation note (superseded by the Run 20 native health implementation below): Node validates `x-tenant-id` against the configured process tenant and excludes `/api/health` from workspace-suspension controls. The Worker now reproduces that contract behind a default-off flag with explicit tenant/allowed-origin bindings; keep fallback until those bindings and staging are verified.


PR #137 (main-based, 2 ahead / 0 behind; head 984b516f1e0fef8dc13ca75ec1147c6dccb1b2fa) remains intentionally excluded. Its patch aliases /api/health to /api/edge-health and asserts that Render is never contacted, which bypasses Node's Origin and configured-tenant x-tenant-id checks. The current native /api/health handler now reproduces those checks behind a default-off flag; /api/edge-health remains separate edge liveness.


## Run 20 — opt-in Node-compatible native API health

The health route is now part of the single canonical Worker registry:
- Group: `health`
- Flag: `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED` (default-off)
- Production required bindings: `RECRUITOS_TENANT_ID` and `RECRUITOS_ALLOWED_ORIGINS`.
- Preview required bindings: `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`.
- It does not require Supabase because Node's health contract does not access the database.
- It checks the request Origin first, then applies the exact trimmed `x-tenant-id` versus configured process-tenant comparison used by Node. It does not use the Worker's separate `x-recruitos-tenant-id` selector and does not enforce workspace suspension, matching Node's explicit health exclusion.
- Only GET returns `{ status: 'ok' }`; unsupported methods return Node-compatible 404.
- Until the flag and bindings are configured, the route resolver returns null and the existing guarded Node/Render fallback remains authoritative.

Current inventory: **24/43 native registrations (55.8%)**; **19 missing** Platform Admin (9), backup/restore (2), billing/Cashfree (6), AI (2). Production has not enabled the health flag.


## Run 22 live binding verification — 2026-11-29

Read-only Cloudflare settings for production Worker `recruitos` show version 27 (deployed 2026-11-25 08:04 UTC), ASSETS present, and `RECRUITOS_DISABLE_LEGACY_API_FALLBACK=false` (fallback permitted). No `RECRUITOS_WORKER_*` native route flags or `RECRUITOS_ALLOWED_ORIGINS` binding are present. Therefore the native health flag is not ready to enable; production `/api/health` remains Node/Render-backed. The existing PR #188 preview script has synthetic production-named bindings, an invalid Supabase host, no secrets and no ASSETS, so it is not a valid authenticated staging environment. Do not use it to claim CRUD or frontend acceptance.

The Run 22 exact Worker source blob is `857c5e5c3fe88ce1a6be393e03905705e670ec7d`; route registry blob remains `77114d5fef58288e01978d330fa2459cf8d5d680`. See [Run 22 ancestry and cutover evidence](Worker-Open-PR-Ancestry-2026-11-29-run22.md) for the 223-open-PR graph, 75-branch ancestry matrix and current Render/Cloudflare snapshots.


## Combined Public API and Data Migration child integration

The combined child branch is based on the current Public API integration branch (PR #245), which itself is based on the latest Platform Foundation head (PR #188). It preserves one `worker-api/routeConfig.js` registry and one `worker.js` dispatcher; it does not replace either file wholesale.

### Route-family ordering and flags

- `public-api`: `RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED`, explicitly `false` in Wrangler defaults.
- `data-migration`: `RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED`, explicitly `false` in Wrangler defaults.
- The Data Migration family is matched before the broad Public API `/api/integrations` family so its owner-session paths cannot be shadowed.
- Data Migration remains reserved while disabled and returns a fail-closed 501 response; it never falls through to the legacy Render proxy.
- Public API Bearer credentials authorize only the Public API scopes and do not authorize Data Migration jobs, error reports or private document attachments.

### Data Migration route contract

| Method | Path | Authorization / behavior |
|---|---|---|
| GET, POST | `/api/integrations/data-migration/jobs` | Owner session; list or create tenant-scoped job |
| GET | `/api/integrations/data-migration/jobs/:jobId` | Owner session; tenant/job-bound status |
| GET | `/api/integrations/data-migration/jobs/:jobId/events` | Owner session; append-only audit events |
| GET | `/api/integrations/data-migration/jobs/:jobId/errors` | Owner session; row-level error report |
| GET | `/api/integrations/data-migration/jobs/:jobId/download` | Owner session; export archive chunks |
| POST | `/api/integrations/data-migration/jobs/:jobId/chunks` | Owner session; resumable encrypted source chunk |
| POST | `/api/integrations/data-migration/jobs/:jobId/preview` | Owner session; dry-run validation and duplicate report |
| POST | `/api/integrations/data-migration/jobs/:jobId/commit` | Owner session; idempotent tenant-scoped import |
| POST | `/api/integrations/data-migration/jobs/:jobId/cancel` | Owner session; cancel uncommitted job |

Production requires its own Supabase URL/service key/tenant ID, document-encryption key and archive-signing key. Preview uses separate Preview Supabase/tenant/encryption/signing bindings. Preview/Production binding collisions are rejected before storage access; both 32-byte base64 keys must be canonical and distinct. The Data Migration flag remains off by default.

### Retention and validation

No scheduled handler or Wrangler Cron trigger is included. Physical encrypted-payload cleanup is deferred to a separately reviewed maintenance release with an operational owner. The four SQL migrations are source-only. Full Node tests/build/lint, disposable PostgreSQL replay/rollback/concurrency, and authenticated isolated two-tenant Cloudflare import/export/attachment E2E remain release gates.


## Worker-native AI, subscription and Cashfree route families (Draft, default-off)

The AI/Billing child integration registers the following specific groups before the catch-all reserved `/api/ai/*` and `/api/billing/*` family:

| Method | Path | Route group | Gate / security |
|---|---|---|---|
| GET | `/api/ai/models` | `ai-generation` | Owner session, server-only Gemini key |
| POST | `/api/ai/generate` | `ai-generation` | Owner session, tenant-scoped reservation, consent and entitlement checks, server-only Gemini key |
| POST | `/api/ai/extract-resume` | `ai-resume-extraction` | Owner session; bounded UTF-8 TXT only; no Gemini call |
| GET, POST | `/api/ai/consent` | `ai-consent` | Workspace owner session; explicit grant/withdraw, tenant/candidate-scoped idempotent RPC and append-only audit |
| GET, POST | `/api/billing/subscription` | `billing-lifecycle` | Owner session; POST requires explicit Cashfree sandbox credentials and safe return URL |
| POST | `/api/billing/cashfree/webhook` | `cashfree-webhook` | Signed raw-byte HMAC; no tenant selector; tenant resolved from verified durable order; Preview rejected |
| GET | `/api/billing/entitlements`, `/api/billing/ai-ledger` | `billing-read` | Tenant-scoped read projection |
| POST | `/api/billing/ai-credits/admin-adjustment` | `ai-credit-adjustment` | Owner session; explicit expiring grant/revoke RPC |
| POST | `/api/billing/ai-credits/refund` | `ai-credit-refund` | Owner session; tenant-locked idempotent full refund |

Each route group has its own Wrangler flag and every flag is explicitly `false` by default. Cashfree mode must equal `sandbox`; the provider origin is fixed to `https://sandbox.cashfree.com/pg`. Preview uses its own Gemini key and rejects Production binding presence/collisions. Cashfree checkout and webhooks are disabled on Preview; any Preview Cashfree credential bindings are rejected. No real payment or Gemini request was made.

Unimplemented AI/Billing paths are captured by `ai-billing-reserved` and return 503 while disabled rather than reaching the legacy Render API. The route groups do not overlap Public API or Data Migration; Data Migration remains ahead of the broad `/api/integrations` Public API matcher.

The owner-managed AI consent lifecycle and UI are now registered but remain default-off; no consent is seeded. The Node API rollback path uses durable reservations, while commercial plan/package publication and full staging validation remain release prerequisites. All AI/Billing routes stay disabled until full Node/build/lint, disposable PostgreSQL replay/rollback/concurrency and authenticated Preview E2E pass.
