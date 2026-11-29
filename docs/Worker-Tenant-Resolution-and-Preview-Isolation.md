# RecruitOS Worker tenant resolution and Preview isolation

**Scope:** recruitosapp-collab/RecruitOS only. This document describes the main-based Worker integration; it does not authorize production cutover or migration application.

## Request tenant resolution

worker.js resolves one tenant context before creating tenant-store, session-store or private-file repositories. The shared helper is worker-api/requestTenant.js.

- Production uses RECRUITOS_TENANT_ID with SUPABASE_URL and SUPABASE_SECRET_KEY.
- Preview uses RECRUITOS_PREVIEW_TENANT_ID with RECRUITOS_PREVIEW_SUPABASE_URL and RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY.
- Preview never falls back to production Supabase URL, service key, document encryption key or setup token. Any production-named Supabase, document-encryption or setup binding present on a Preview request causes HTTP 503 before API routing, proxying or asset handling.
- Preview documents require RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY and Preview owner setup requires RECRUITOS_PREVIEW_SETUP_TOKEN.
- The Worker detects the configured production workers.dev host separately from other RecruitOS workers.dev preview hosts.
- When both production and Preview tenant IDs are supplied, equal IDs fail closed at the Worker preflight before any health or API route, including legacy-fallback routes. Preview API origin must also differ from the production API origin (the configured production override or default Render origin); equality fails closed before proxying. When both production and Preview Supabase credentials are supplied to Preview, identical project origins or service keys fail closed; Preview also rejects production-named credential bindings even when their values differ.
- Preview requests cannot override the Preview tenant using x-recruitos-tenant-id.
- Production request tenant selection is disabled by default. Enabling RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED=true also requires a configured Preview tenant ID. The selector is only an untrusted tenant hint; protected handlers must still verify the durable session and active membership in the selected tenant.
- The selector is rejected for Public API v1, owner setup/setup-status, platform readiness/Admin and Cashfree webhooks. Public API tenant identity remains derived from its verified bearer credential.

## Route readiness

worker-api/routeConfig.js now evaluates environment-specific required bindings. A Preview route cannot become ready merely because production SUPABASE_URL, SUPABASE_SECRET_KEY and RECRUITOS_TENANT_ID are present. Documents and owner setup additionally require their environment-specific encryption/setup bindings.

All six route-family flags remain default-off.

## Required isolated Preview configuration

Configure these only in the isolated RecruitOS Preview environment:

- RECRUITOS_PREVIEW_SUPABASE_URL
- RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY
- RECRUITOS_PREVIEW_TENANT_ID
- RECRUITOS_PREVIEW_SETUP_TOKEN (only for owner setup)
- RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY (only for document routes)
- RECRUITOS_PREVIEW_PRIVATE_DOCUMENTS_BUCKET (optional; defaults to the bucket name inside the isolated Preview project)

Do not bind the production Supabase service-role key to a Preview Worker. Use a separate disposable Supabase project and separate encryption/setup credentials. No Preview-to-production data copy is permitted.

## Verification status

Regression tests were added for tenant normalization, production/Preview defaults, missing/colliding tenant bindings, selector restrictions, Preview-only Supabase access, Preview credential collision and production selector default-off behavior. They are authored but require execution in a complete local checkout. PostgreSQL migrations remain unapplied. No production DB write or Cloudflare binding change was performed.


## Legacy upstream origin allowlist

- Production fallback defaults to the exact host `recruitos-api.onrender.com`. If `RECRUITOS_API_ORIGIN` is overridden, `RECRUITOS_API_ORIGIN_ALLOWED_HOST` must exactly match the configured URL hostname.
- Preview fallback requires both `RECRUITOS_PREVIEW_API_ORIGIN` and `RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST`; the host comparison is exact and HTTPS-only.
- No wildcard, arbitrary host, port, credentials, path, query or fragment is accepted. This constrains the single generic upstream fetch without removing the Render rollback path.


## Health endpoints and Preview isolation — 2026-11-29

Preview isolation runs before both `/api/health` and `/api/edge-health`. In addition to rejecting production-named Supabase, document-encryption and setup bindings, the Worker now rejects a Preview API origin that equals the production API origin (including the configured `RECRUITOS_API_ORIGIN` override or the default Render origin) and rejects equal Preview/production tenant IDs. These checks execute before health responses, legacy upstream fetches or static asset access, including for routes that are not yet native Worker handlers.

`GET /api/health` has an opt-in native Worker route behind `RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED` (default-off). Production requires `RECRUITOS_TENANT_ID` and `RECRUITOS_ALLOWED_ORIGINS`; Preview requires `RECRUITOS_PREVIEW_TENANT_ID` and `RECRUITOS_PREVIEW_ALLOWED_ORIGINS`. The handler checks Origin first, then compares trimmed `x-tenant-id` with the configured environment tenant exactly as Node does. It does not use `x-recruitos-tenant-id` and does not enforce workspace suspension because `server/index.js` explicitly excludes `/api/health` from `platform_workspace_controls`. Unsupported methods return Node-compatible 404. Until the flag and both bindings are configured, `/api/health` remains on the guarded Node/Render fallback. `GET /api/edge-health` is separate Worker-local liveness and does not prove API/Render health.

Regression tests cover default and overridden production API-origin collisions plus case-insensitive tenant-ID collisions across health, edge-health and a legacy API path. The full repository test suite remains pending.


## Preview legacy API fallback tenant pinning — Run 20

When a Preview API path is not yet native in the Worker and is sent to the isolated Preview Node API, the Worker now requires a non-empty `RECRUITOS_PREVIEW_TENANT_ID` before proxying. A caller-supplied `x-tenant-id` that differs from that binding is rejected with HTTP 403. For an accepted Preview proxy request, the Worker injects the bound Preview tenant as `x-tenant-id` on the upstream request. Node's `server/tenantIsolation.js` then validates that header against the Preview Node process's configured tenant; a mismatch fails at the upstream rather than selecting another tenant.

This applies to legacy Preview API routes as well as health fallback. It prevents a Preview caller from choosing the production tenant through `x-tenant-id`, and it makes a Preview backend configured for a different tenant fail closed. `/api/edge-health` remains Worker-local liveness and does not require a tenant binding because it does not access the API or data.
